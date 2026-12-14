package expo.modules.exapaynative

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.UUID
import javax.crypto.KeyGenerator
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.Promise
import java.security.spec.X509EncodedKeySpec
import java.security.MessageDigest
import android.content.pm.PackageManager

class ExaPayNativeModule : Module() {
  companion object {
    private val SERVICE_UUID: UUID = UUID.fromString("4967e2c1-5036-4b92-a45d-2c057f674a11")
    private val DATA_UUID: UUID = UUID.fromString("4967e2c2-5036-4b92-a45d-2c057f674a11")
    private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
  }

  private var scanner: ScanCallback? = null
  private var advertiser: AdvertiseCallback? = null
  private var gattServer: BluetoothGattServer? = null
  private var peripheralCharacteristic: BluetoothGattCharacteristic? = null
  private var connectedPeer: BluetoothDevice? = null
  private var centralGatt: BluetoothGatt? = null
  private var centralCharacteristic: BluetoothGattCharacteristic? = null
  private var pendingWrite = false
  private var pendingWriteId: String? = null
  private var pendingPeripheralWriteId: String? = null
  private var maxAttPayloadBytes = 20
  private var centralSubscriptionReady = false
  private var connectivityManager: ConnectivityManager? = null
  private var connectivityCallback: ConnectivityManager.NetworkCallback? = null

  private val context: Context
    get() = appContext.reactContext ?: error("React context unavailable")

  private val adapter: BluetoothAdapter?
    get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  override fun definition() = ModuleDefinition {
    Name("ExaPayNative")
    Events("deviceFound", "bleState", "bleChunk", "bleWriteAck", "connectivityChanged")

    OnCreate {
      val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      connectivityManager = manager
      val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = emitConnectivity()
        override fun onLost(network: Network) = emitConnectivity()
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = emitConnectivity()
      }
      connectivityCallback = callback
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) manager.registerDefaultNetworkCallback(callback)
      else manager.registerNetworkCallback(NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), callback)
      emitConnectivity()
    }

    OnDestroy {
      connectivityCallback?.let { callback -> runCatching { connectivityManager?.unregisterNetworkCallback(callback) } }
      connectivityCallback = null
      connectivityManager = null
    }

    AsyncFunction("getNetworkStatus") { networkStatus() }

    AsyncFunction("capabilities") {
      val bluetooth = adapter
      mapOf(
        "platform" to "android",
        "bleAvailable" to (bluetooth != null && bluetooth.isEnabled),
        "centralAvailable" to (bluetooth?.bluetoothLeScanner != null),
        "peripheralAvailable" to (bluetooth?.bluetoothLeAdvertiser != null),
        "hardwareKeyStoreAvailable" to true,
        "secureElementAttestation" to "UNVERIFIED_UNTIL_SERVER_VALIDATION",
      )
    }

    AsyncFunction("startScan") {
      requirePermission(Manifest.permission.BLUETOOTH_SCAN, Build.VERSION.SDK_INT >= 31)
      requirePermission(Manifest.permission.ACCESS_FINE_LOCATION, Build.VERSION.SDK_INT < 31)
      val bluetooth = adapter ?: error("BLE_UNAVAILABLE")
      val callback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
          val device = result.device
          sendEvent("deviceFound", mapOf(
            "id" to device.address,
            "name" to (device.name ?: result.scanRecord?.deviceName ?: "ExaEarn device"),
            "rssi" to result.rssi,
            "bonded" to (device.bondState == BluetoothDevice.BOND_BONDED),
          ))
        }
        override fun onScanFailed(errorCode: Int) { sendEvent("bleState", mapOf("state" to "scan_failed", "code" to errorCode)) }
      }
      scanner = callback
      bluetooth.bluetoothLeScanner.startScan(
        listOf(ScanFilter.Builder().setServiceUuid(android.os.ParcelUuid(SERVICE_UUID)).build()),
        ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), callback,
      )
      true
    }

    Function("stopScan") {
      scanner?.let { adapter?.bluetoothLeScanner?.stopScan(it) }
      scanner = null
      true
    }

    AsyncFunction("startAdvertising") {
      requirePermission(Manifest.permission.BLUETOOTH_ADVERTISE, Build.VERSION.SDK_INT >= 31)
      val bluetooth = adapter ?: error("BLE_UNAVAILABLE")
      val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
      val callback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) { sendEvent("bleState", mapOf("state" to "advertising")) }
        override fun onStartFailure(errorCode: Int) { sendEvent("bleState", mapOf("state" to "advertising_failed", "code" to errorCode)) }
      }
      advertiser = callback
      val server = manager.openGattServer(context, object : BluetoothGattServerCallback() {
        override fun onServiceAdded(status: Int, service: BluetoothGattService) {
          if (status != BluetoothGatt.GATT_SUCCESS) {
            sendEvent("bleState", mapOf("state" to "service_unavailable", "status" to status))
            return
          }
          val leAdvertiser = bluetooth.bluetoothLeAdvertiser
          if (leAdvertiser == null) {
            sendEvent("bleState", mapOf("state" to "advertising_failed", "reason" to "BLE_ADVERTISER_UNAVAILABLE"))
            return
          }
          leAdvertiser.startAdvertising(
            AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).setConnectable(true).setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM).build(),
            AdvertiseData.Builder().addServiceUuid(android.os.ParcelUuid(SERVICE_UUID)).setIncludeDeviceName(false).build(), callback,
          )
        }
        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
          if (newState == BluetoothProfile.STATE_CONNECTED) {
            connectedPeer = device
          } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
            if (connectedPeer?.address == device.address) connectedPeer = null
            centralSubscriptionReady = false
            pendingPeripheralWriteId = null
            sendEvent("bleState", mapOf("state" to "disconnected", "id" to device.address))
          }
        }
        override fun onCharacteristicWriteRequest(device: BluetoothDevice, requestId: Int, characteristic: BluetoothGattCharacteristic, preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray) {
          if (characteristic.uuid != DATA_UUID || offset != 0 || value.size > 512 || device.bondState != BluetoothDevice.BOND_BONDED) {
            if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_INSUFFICIENT_AUTHENTICATION, 0, null)
            return
          }
          sendEvent("bleChunk", mapOf("id" to device.address, "data" to Base64.encodeToString(value, Base64.NO_WRAP)))
          if (responseNeeded) gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
        }
        override fun onDescriptorWriteRequest(device: BluetoothDevice, requestId: Int, descriptor: BluetoothGattDescriptor, preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray) {
          val valid = descriptor.uuid == CCCD_UUID && offset == 0 && value.contentEquals(BluetoothGattDescriptor.ENABLE_INDICATION_VALUE)
          if (responseNeeded) gattServer?.sendResponse(device, requestId, if (valid) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED, 0, null)
          if (valid && device.bondState == BluetoothDevice.BOND_BONDED) {
            centralSubscriptionReady = true
            if (maxAttPayloadBytes >= 91) {
              sendEvent("bleState", mapOf("state" to "peripheral_connected", "id" to device.address,
                "bonded" to true, "encrypted" to true, "maxWriteBytes" to maxAttPayloadBytes))
            }
          }
        }
        override fun onMtuChanged(device: BluetoothDevice, mtu: Int) {
          maxAttPayloadBytes = (mtu - 3).coerceAtLeast(20)
          if (centralSubscriptionReady && connectedPeer?.address == device.address) {
            sendEvent("bleState", mapOf("state" to (if (maxAttPayloadBytes >= 91) "peripheral_connected" else "service_unavailable"),
              "id" to device.address, "maxWriteBytes" to maxAttPayloadBytes))
          }
        }
        override fun onNotificationSent(device: BluetoothDevice, status: Int) {
          val writeId = pendingPeripheralWriteId
          pendingPeripheralWriteId = null
          if (writeId != null) sendEvent("bleWriteAck", mapOf("writeId" to writeId, "ok" to (status == BluetoothGatt.GATT_SUCCESS), "status" to status))
        }
      }) ?: error("GATT_SERVER_UNAVAILABLE")
      val characteristic = BluetoothGattCharacteristic(
        DATA_UUID,
        BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_INDICATE,
        BluetoothGattCharacteristic.PERMISSION_WRITE_ENCRYPTED_MITM,
      )
      characteristic.addDescriptor(BluetoothGattDescriptor(CCCD_UUID, BluetoothGattDescriptor.PERMISSION_READ_ENCRYPTED_MITM or BluetoothGattDescriptor.PERMISSION_WRITE_ENCRYPTED_MITM))
      val service = BluetoothGattService(SERVICE_UUID, BluetoothGattService.SERVICE_TYPE_PRIMARY)
      service.addCharacteristic(characteristic)
      check(server.addService(service)) { "GATT_SERVICE_UNAVAILABLE" }
      gattServer = server
      peripheralCharacteristic = characteristic
      true
    }

    Function("stopAdvertising") {
      advertiser?.let { adapter?.bluetoothLeAdvertiser?.stopAdvertising(it) }
      advertiser = null
      gattServer?.close()
      gattServer = null
      peripheralCharacteristic = null
      connectedPeer = null
      true
    }

    AsyncFunction("bond") { address: String ->
      requirePermission(Manifest.permission.BLUETOOTH_CONNECT, Build.VERSION.SDK_INT >= 31)
      val device = adapter?.getRemoteDevice(address) ?: error("BLE_UNAVAILABLE")
      if (device.bondState == BluetoothDevice.BOND_BONDED) return@AsyncFunction true
      if (!device.createBond()) return@AsyncFunction false
      repeat(30) {
        if (device.bondState == BluetoothDevice.BOND_BONDED) return@AsyncFunction true
        if (device.bondState == BluetoothDevice.BOND_NONE && it > 1) return@AsyncFunction false
        Thread.sleep(1000)
      }
      false
    }

    AsyncFunction("connect") { address: String ->
      requirePermission(Manifest.permission.BLUETOOTH_CONNECT, Build.VERSION.SDK_INT >= 31)
      val device = adapter?.getRemoteDevice(address) ?: error("BLE_UNAVAILABLE")
      check(device.bondState == BluetoothDevice.BOND_BONDED) { "BLE_BOND_REQUIRED" }
      centralGatt?.close()
      centralGatt = device.connectGatt(context, false, object : BluetoothGattCallback() {
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
          if (status == BluetoothGatt.GATT_SUCCESS && newState == BluetoothProfile.STATE_CONNECTED) {
            if (!gatt.requestMtu(247)) gatt.discoverServices()
          } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
            pendingWrite = false
            pendingWriteId = null
            sendEvent("bleState", mapOf("state" to "disconnected", "id" to gatt.device.address))
          }
        }
        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
          centralCharacteristic = gatt.getService(SERVICE_UUID)?.getCharacteristic(DATA_UUID)
          if (status != BluetoothGatt.GATT_SUCCESS || centralCharacteristic == null) {
            sendEvent("bleState", mapOf("state" to "service_unavailable"))
            return
          }
          gatt.setCharacteristicNotification(centralCharacteristic, true)
          val descriptor = centralCharacteristic?.getDescriptor(CCCD_UUID) ?: return
          descriptor.value = BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
          gatt.writeDescriptor(descriptor)
        }
        override fun onMtuChanged(gatt: BluetoothGatt, mtu: Int, status: Int) {
          if (status == BluetoothGatt.GATT_SUCCESS) maxAttPayloadBytes = (mtu - 3).coerceAtLeast(20)
          gatt.discoverServices()
        }
        override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
          if (descriptor.uuid != CCCD_UUID) return
          if (status == BluetoothGatt.GATT_SUCCESS && maxAttPayloadBytes >= 91) {
            sendEvent("bleState", mapOf("state" to "connected", "id" to gatt.device.address,
              "bonded" to true, "encrypted" to true, "maxWriteBytes" to maxAttPayloadBytes))
          } else {
            sendEvent("bleState", mapOf("state" to "service_unavailable", "id" to gatt.device.address, "status" to status))
          }
        }
        override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
          if (characteristic.uuid == DATA_UUID) sendEvent("bleChunk", mapOf("id" to gatt.device.address, "data" to Base64.encodeToString(value, Base64.NO_WRAP)))
        }
        override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
          pendingWrite = false
          val writeId = pendingWriteId
          pendingWriteId = null
          if (writeId != null) sendEvent("bleWriteAck", mapOf("writeId" to writeId, "ok" to (status == BluetoothGatt.GATT_SUCCESS), "status" to status))
        }
      }, BluetoothDevice.TRANSPORT_LE)
      true
    }

    AsyncFunction("sendChunk") { encoded: String, writeId: String ->
      requirePermission(Manifest.permission.BLUETOOTH_CONNECT, Build.VERSION.SDK_INT >= 31)
      require(writeId.matches(Regex("^[a-f0-9]{32}-[0-9]{1,4}$"))) { "BLE_WRITE_ID_INVALID" }
      val bytes = Base64.decode(encoded, Base64.NO_WRAP)
      check(bytes.size in 1..180) { "BLE_CHUNK_SIZE_INVALID" }
      check(bytes.size <= maxAttPayloadBytes) { "BLE_PEER_MTU_TOO_SMALL" }
      val gatt = centralGatt
      if (gatt != null && centralCharacteristic != null) {
        check(gatt.device.bondState == BluetoothDevice.BOND_BONDED) { "BLE_LINK_NOT_ENCRYPTED" }
        check(!pendingWrite) { "BLE_WRITE_IN_PROGRESS" }
        pendingWrite = true
        pendingWriteId = writeId
        val characteristic = centralCharacteristic!!
        if (Build.VERSION.SDK_INT >= 33) {
          if (gatt.writeCharacteristic(characteristic, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) != BluetoothGatt.GATT_SUCCESS) {
            pendingWrite = false; pendingWriteId = null
            error("BLE_WRITE_REJECTED")
          }
        } else {
          @Suppress("DEPRECATION")
          characteristic.value = bytes
          @Suppress("DEPRECATION")
          characteristic.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
          @Suppress("DEPRECATION")
          if (!gatt.writeCharacteristic(characteristic)) {
            pendingWrite = false; pendingWriteId = null
            error("BLE_WRITE_REJECTED")
          }
        }
        return@AsyncFunction true
      }
      val peer = connectedPeer ?: error("BLE_NOT_CONNECTED")
      check(peer.bondState == BluetoothDevice.BOND_BONDED) { "BLE_LINK_NOT_ENCRYPTED" }
      check(pendingPeripheralWriteId == null) { "BLE_WRITE_IN_PROGRESS" }
      val characteristic = peripheralCharacteristic ?: error("GATT_SERVER_UNAVAILABLE")
      pendingPeripheralWriteId = writeId
      if (Build.VERSION.SDK_INT >= 33) {
        if (gattServer?.notifyCharacteristicChanged(peer, characteristic, true, bytes) != BluetoothStatusCodes.SUCCESS) {
          pendingPeripheralWriteId = null
          error("BLE_NOTIFY_FAILED")
        }
      }
      else {
        @Suppress("DEPRECATION")
        characteristic.value = bytes
        @Suppress("DEPRECATION")
        if (gattServer?.notifyCharacteristicChanged(peer, characteristic, true) != true) {
          pendingPeripheralWriteId = null
          error("BLE_NOTIFY_FAILED")
        }
      }
      true
    }

    Function("disconnect") {
      centralGatt?.disconnect()
      centralGatt?.close()
      centralGatt = null
      centralCharacteristic = null
      pendingWrite = false
      pendingWriteId = null
      pendingPeripheralWriteId = null
      true
    }

    AsyncFunction("createSigningKey") { alias: String, challengeBase64: String, requireStrongBox: Boolean ->
      require(alias.matches(Regex("^[A-Za-z0-9._-]{1,80}$"))) { "INVALID_KEY_ALIAS" }
      val challenge = Base64.decode(challengeBase64, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
      require(challenge.size == 32) { "INVALID_ATTESTATION_CHALLENGE" }
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      if (!store.containsAlias(alias)) {
        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .setAttestationChallenge(challenge)
          .setUserAuthenticationRequired(true)
          .setInvalidatedByBiometricEnrollment(true)
          .apply {
            if (Build.VERSION.SDK_INT >= 30) {
              setUserAuthenticationParameters(30, KeyProperties.AUTH_BIOMETRIC_STRONG)
            } else {
              setUserAuthenticationValidityDurationSeconds(30)
            }
            if (requireStrongBox && Build.VERSION.SDK_INT >= 28) setIsStrongBoxBacked(true)
          }
          .build()
        generator.initialize(spec)
        generator.generateKeyPair()
      }
      val privateKey = store.getKey(alias, null) as java.security.PrivateKey
      val publicKey = store.getCertificate(alias).publicKey as ECPublicKey
      val keyInfo = java.security.KeyFactory.getInstance(privateKey.algorithm, "AndroidKeyStore").getKeySpec(privateKey, KeyInfo::class.java)
      val level = if (Build.VERSION.SDK_INT >= 31) when (keyInfo.securityLevel) {
        KeyProperties.SECURITY_LEVEL_STRONGBOX -> "STRONGBOX"
        KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE"
        else -> "SOFTWARE_OR_UNKNOWN"
      } else if (keyInfo.isInsideSecureHardware) "HARDWARE_BACKED_LEVEL_UNVERIFIED" else "SOFTWARE_OR_UNKNOWN"
      val chain = store.getCertificateChain(alias).map { Base64.encodeToString(it.encoded, Base64.NO_WRAP) }
      val signingDigests = if (Build.VERSION.SDK_INT >= 28) {
        context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
          .signingInfo?.apkContentsSigners?.map { signer ->
            val digest = MessageDigest.getInstance("SHA-256").digest(signer.toByteArray())
            digest.joinToString("") { byte -> "%02x".format(byte) }
          } ?: emptyList()
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
          .signatures?.map { signer ->
            val digest = MessageDigest.getInstance("SHA-256").digest(signer.toByteArray())
            digest.joinToString("") { byte -> "%02x".format(byte) }
          } ?: emptyList()
      }
      mapOf("alias" to alias,
        "publicKeySpkiBase64" to Base64.encodeToString(publicKey.encoded, Base64.NO_WRAP),
        "securityLevel" to level,
        "attestationChainBase64" to chain,
        "applicationPackageName" to context.packageName,
        "applicationSigningCertSha256" to signingDigests)
    }

    AsyncFunction("signPayload") { alias: String, payloadBase64: String ->
      require(!alias.startsWith("exaearn-smart-access-")) { "SMART_ACCESS_KEY_REQUIRES_BIOMETRIC_SIGNING" }
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val key = store.getKey(alias, null) as? java.security.PrivateKey ?: error("DEVICE_KEY_NOT_FOUND")
      val signature = Signature.getInstance("SHA256withECDSA").apply { initSign(key); update(Base64.decode(payloadBase64, Base64.NO_WRAP)) }.sign()
      Base64.encodeToString(signature, Base64.NO_WRAP)
    }

    AsyncFunction("verifyOfflineAuthorization") { publicKeyPem: String, payloadBase64: String, signatureBase64: String ->
      val pem = publicKeyPem
        .replace("-----BEGIN PUBLIC KEY-----", "")
        .replace("-----END PUBLIC KEY-----", "")
        .replace("\\s".toRegex(), "")
      val der = Base64.decode(pem, Base64.NO_WRAP)
      val publicKey = java.security.KeyFactory.getInstance("RSA")
        .generatePublic(X509EncodedKeySpec(der))
      val signature = Signature.getInstance("SHA256withRSA").apply {
        initVerify(publicKey)
        update(Base64.decode(payloadBase64, Base64.NO_WRAP))
      }
      signature.verify(Base64.decode(signatureBase64, Base64.NO_WRAP))
    }

    AsyncFunction("signPayloadWithBiometric") { alias: String, payloadBase64: String, promise: Promise ->
      val activity = context as? FragmentActivity
      if (activity == null) {
        promise.reject("BIOMETRIC_UNAVAILABLE", "Native biometric prompt requires a FragmentActivity", null)
        return@AsyncFunction
      }
      val authenticators = if (Build.VERSION.SDK_INT >= 30) {
        BiometricManager.Authenticators.BIOMETRIC_STRONG
      } else {
        BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.BIOMETRIC_STRONG
      }
      val capability = BiometricManager.from(context).canAuthenticate(authenticators)
      if (capability != BiometricManager.BIOMETRIC_SUCCESS) {
        promise.reject("BIOMETRIC_UNAVAILABLE", "No supported biometric authenticator is enrolled", null)
        return@AsyncFunction
      }
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val key = store.getKey(alias, null) as? java.security.PrivateKey ?: run {
        promise.reject("DEVICE_KEY_NOT_FOUND", "The native Smart Access key is unavailable", null)
        return@AsyncFunction
      }
      val signature = Signature.getInstance("SHA256withECDSA")
      signature.initSign(key)
      val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(context),
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            try {
              val cryptoSignature = result.cryptoObject?.signature ?: throw IllegalStateException("BIOMETRIC_CRYPTO_OBJECT_UNAVAILABLE")
              cryptoSignature.update(Base64.decode(payloadBase64, Base64.NO_WRAP))
              val encoded = Base64.encodeToString(cryptoSignature.sign(), Base64.NO_WRAP)
              promise.resolve(encoded)
            } catch (error: Throwable) {
              promise.reject("BIOMETRIC_SIGN_FAILED", error.message ?: "Biometric signing failed", error)
            }
          }
          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            promise.reject("BIOMETRIC_AUTH_ERROR", errString.toString(), null)
          }
        })
      val promptInfo = BiometricPrompt.PromptInfo.Builder()
        .setTitle("Confirm ExaEarn Smart Access")
        .setSubtitle("Authenticate with your enrolled fingerprint or face")
        .setNegativeButtonText("Cancel")
        .setAllowedAuthenticators(authenticators)
        .build()
      prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(signature))
    }

    Function("deleteSigningKey") { alias: String ->
      KeyStore.getInstance("AndroidKeyStore").apply { load(null); deleteEntry(alias) }
      true
    }
  }

  private fun requirePermission(permission: String, required: Boolean) {
    if (!required) return
    if (context.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
      error("BLE_PERMISSION_REQUIRED:$permission")
    }
  }

  private fun networkStatus(): Map<String, Any?> {
    val manager = connectivityManager ?: (context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager)
    val network = manager?.activeNetwork
    val capabilities = network?.let { manager.getNetworkCapabilities(it) }
    val connected = capabilities != null
    val hasInternet = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    val validated = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } else null
    val internetReachable = if (!hasInternet) false else validated
    val transport = when {
      capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "wifi"
      capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> "cellular"
      capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true -> "ethernet"
      capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true -> "vpn"
      else -> "other"
    }
    return mapOf("connected" to connected, "internetReachable" to internetReachable, "transport" to transport)
  }

  private fun emitConnectivity() {
    sendEvent("connectivityChanged", networkStatus())
  }
}
