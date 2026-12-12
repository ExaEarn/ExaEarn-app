import CoreBluetooth
import CryptoKit
import DeviceCheck
import ExpoModulesCore
import LocalAuthentication
import Network
import Security

public final class ExaPayNativeModule: Module, CBCentralManagerDelegate, CBPeripheralManagerDelegate, CBPeripheralDelegate {
  private let serviceId = CBUUID(string: "4967E2C1-5036-4B92-A45D-2C057F674A11")
  private let dataId = CBUUID(string: "4967E2C2-5036-4B92-A45D-2C057F674A11")
  private var central: CBCentralManager!
  private var peripheralManager: CBPeripheralManager!
  private var discovered: [String: CBPeripheral] = [:]
  private var connected: CBPeripheral?
  private var writeCharacteristic: CBCharacteristic?
  private var notifyCharacteristic: CBMutableCharacteristic?
  private var pendingChunks: [(data: Data, writeId: String)] = []
  private var pendingWriteId: String?
  private var advertisingRequested = false
  private var subscribedCentral: CBCentral?
  private var maxAttPayloadBytes = 20
  private var networkMonitor: NWPathMonitor?
  private let networkQueue = DispatchQueue(label: "com.exaearn.connectivity")
  private var currentNetworkStatus: [String: Any] = ["connected": NSNull(), "internetReachable": NSNull(), "transport": "unknown"]

  public func definition() -> ModuleDefinition {
    Name("ExaPayNative")
    Events("deviceFound", "bleState", "bleChunk", "bleWriteAck", "connectivityChanged")

    OnCreate {
      self.central = CBCentralManager(delegate: self, queue: nil)
      self.peripheralManager = CBPeripheralManager(delegate: self, queue: nil)
      let monitor = NWPathMonitor()
      monitor.pathUpdateHandler = { [weak self] path in
        guard let self else { return }
        let transport = path.usesInterfaceType(.wifi) ? "wifi"
          : path.usesInterfaceType(.cellular) ? "cellular"
          : path.usesInterfaceType(.wiredEthernet) ? "ethernet" : "other"
        let status: [String: Any] = [
          "connected": path.status == .satisfied,
          // NWPathMonitor reports an available route, not verified public internet reachability.
          "internetReachable": NSNull(),
          "transport": transport,
          "expensive": path.isExpensive,
          "constrained": path.isConstrained,
        ]
        self.currentNetworkStatus = status
        self.sendEvent("connectivityChanged", status)
      }
      self.networkMonitor = monitor
      monitor.start(queue: self.networkQueue)
    }

    OnDestroy {
      self.networkMonitor?.cancel()
      self.networkMonitor = nil
    }

    AsyncFunction("getNetworkStatus") { self.currentNetworkStatus }

    AsyncFunction("capabilities") { () -> [String: Any] in
      ["platform": "ios", "bleAvailable": self.central.state == .poweredOn,
       "centralAvailable": self.central.state == .poweredOn,
       "peripheralAvailable": self.peripheralManager.state == .poweredOn,
       "secureEnclaveKeyCreation": SecureEnclave.isAvailable,
       "appAttestAvailable": DCAppAttestService.shared.isSupported]
    }

    AsyncFunction("startScan") { () throws -> Bool in
      guard self.central.state == .poweredOn else { throw NativeError.bluetoothUnavailable }
      self.central.scanForPeripherals(withServices: [self.serviceId], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
      return true
    }
    Function("stopScan") { self.central.stopScan(); return true }

    AsyncFunction("startAdvertising") { () throws -> Bool in
      guard self.peripheralManager.state == .poweredOn else { throw NativeError.bluetoothUnavailable }
      self.notifyCharacteristic = CBMutableCharacteristic(type: self.dataId,
        properties: [.indicate, .indicateEncryptionRequired, .write, .writeWithoutResponse],
        value: nil,
        permissions: [.writeEncryptionRequired])
      let service = CBMutableService(type: self.serviceId, primary: true)
      service.characteristics = [self.notifyCharacteristic!]
      self.advertisingRequested = true
      self.peripheralManager.add(service)
      return true
    }
    Function("stopAdvertising") { self.advertisingRequested = false; self.peripheralManager.stopAdvertising(); self.peripheralManager.removeAllServices(); return true }
    Function("disconnect") {
      if let peer = self.connected { self.central.cancelPeripheralConnection(peer) }
      self.connected = nil
      self.writeCharacteristic = nil
      self.subscribedCentral = nil
      self.pendingChunks.removeAll()
      self.advertisingRequested = false
      self.peripheralManager.stopAdvertising()
      self.peripheralManager.removeAllServices()
      return true
    }

    AsyncFunction("connect") { (identifier: String) throws -> Bool in
      guard let peer = self.discovered[identifier], self.central.state == .poweredOn else { throw NativeError.peerUnavailable }
      self.central.connect(peer, options: nil)
      return true
    }

    AsyncFunction("sendChunk") { (base64: String, writeId: String) throws -> Bool in
      guard writeId.range(of: "^[a-f0-9]{32}-[0-9]{1,4}$", options: .regularExpression) != nil else { throw NativeError.invalidChunk }
      guard let bytes = Data(base64Encoded: base64), !bytes.isEmpty, bytes.count <= 180 else { throw NativeError.invalidChunk }
      guard bytes.count <= self.maxAttPayloadBytes else { throw NativeError.invalidChunk }
      if let peer = self.connected, let characteristic = self.writeCharacteristic {
        guard self.pendingWriteId == nil else { throw NativeError.invalidChunk }
        self.pendingWriteId = writeId
        peer.writeValue(bytes, for: characteristic, type: .withResponse)
        return true
      }
      guard let notify = self.notifyCharacteristic else { throw NativeError.peerUnavailable }
      if self.peripheralManager.updateValue(bytes, for: notify, onSubscribedCentrals: nil) {
        self.sendEvent("bleWriteAck", ["writeId": writeId, "ok": true, "mode": "accepted_by_corebluetooth"])
      } else {
        guard self.pendingChunks.count < 256 else { throw NativeError.invalidChunk }
        self.pendingChunks.append((bytes, writeId))
      }
      return true
    }

    AsyncFunction("createSigningKey") { (alias: String, requireBiometric: Bool) throws -> [String: Any] in
      try self.createSecureEnclaveKey(alias: alias, requireBiometric: requireBiometric)
    }

    AsyncFunction("signPayload") { (alias: String, payloadBase64: String) throws -> String in
      guard let payload = Data(base64Encoded: payloadBase64) else { throw NativeError.invalidPayload }
      return try self.signWithSecureEnclave(alias: alias, payload: payload)
    }

    AsyncFunction("verifyOfflineAuthorization") { (publicKeyPem: String, payloadBase64: String, signatureBase64: String) throws -> Bool in
      guard let payload = Data(base64Encoded: payloadBase64),
            let signature = Data(base64Encoded: signatureBase64) else { throw NativeError.invalidPayload }
      let pem = publicKeyPem
        .replacingOccurrences(of: "-----BEGIN PUBLIC KEY-----", with: "")
        .replacingOccurrences(of: "-----END PUBLIC KEY-----", with: "")
        .replacingOccurrences(of: "\n", with: "")
        .replacingOccurrences(of: "\r", with: "")
      guard let der = Data(base64Encoded: pem) else { throw NativeError.keyUnavailable }
      let keyAttributes: [String: Any] = [
        kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
        kSecAttrKeyClass as String: kSecAttrKeyClassPublic,
      ]
      var keyError: Unmanaged<CFError>?
      guard let key = SecKeyCreateWithData(der as CFData, keyAttributes as CFDictionary, &keyError) else { throw NativeError.keyUnavailable }
      var verifyError: Unmanaged<CFError>?
      let valid = SecKeyVerifySignature(key, .rsaSignatureMessagePKCS1v15SHA256, payload as CFData, signature as CFData, &verifyError)
      if !valid { return false }
      return true
    }

    Function("deleteSigningKey") { (alias: String) throws -> Bool in
      guard alias.range(of: "^[A-Za-z0-9._-]{1,80}$", options: .regularExpression) != nil else { throw NativeError.keyUnavailable }
      let tag = Data(("com.exaearn.exapay." + alias).utf8)
      let query: [String: Any] = [kSecClass as String: kSecClassKey,
        kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
        kSecAttrApplicationTag as String: tag]
      let status = SecItemDelete(query as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else { throw NativeError.keyUnavailable }
      return true
    }

    AsyncFunction("generateAppAttestKey") { () async throws -> String in
      guard DCAppAttestService.shared.isSupported else { throw NativeError.appAttestUnsupported }
      return try await withCheckedThrowingContinuation { continuation in
        DCAppAttestService.shared.generateKey { keyId, error in
          if let error { continuation.resume(throwing: error); return }
          guard let keyId else { continuation.resume(throwing: NativeError.appAttestFailed); return }
          continuation.resume(returning: keyId)
        }
      }
    }

    AsyncFunction("attestAppKey") { (keyId: String, challengeBase64Url: String) async throws -> String in
      guard DCAppAttestService.shared.isSupported,
            let challenge = Data(base64URLEncoded: challengeBase64Url) else { throw NativeError.appAttestUnsupported }
      let clientHash = Data(SHA256.hash(data: challenge))
      return try await withCheckedThrowingContinuation { continuation in
        DCAppAttestService.shared.attestKey(keyId, clientDataHash: clientHash) { object, error in
          if let error { continuation.resume(throwing: error); return }
          guard let object else { continuation.resume(throwing: NativeError.appAttestFailed); return }
          continuation.resume(returning: object.base64EncodedString())
        }
      }
    }
    AsyncFunction("assertAppKey") { (keyId: String, payloadBase64: String) async throws -> String in
      guard DCAppAttestService.shared.isSupported,
            let payload = Data(base64Encoded: payloadBase64) else { throw NativeError.appAttestUnsupported }
      let clientHash = Data(SHA256.hash(data: payload))
      return try await withCheckedThrowingContinuation { continuation in
        DCAppAttestService.shared.generateAssertion(keyId, clientDataHash: clientHash) { assertion, error in
          if let error { continuation.resume(throwing: error); return }
          guard let assertion else { continuation.resume(throwing: NativeError.appAttestFailed); return }
          continuation.resume(returning: assertion.base64EncodedString())
        }
      }
    }
  }

  public func centralManagerDidUpdateState(_ central: CBCentralManager) {
    sendEvent("bleState", ["state": central.state == .poweredOn ? "ready" : "unavailable"])
  }
  public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    let key = peripheral.identifier.uuidString
    discovered[key] = peripheral
    sendEvent("deviceFound", ["id": key, "name": peripheral.name ?? "ExaEarn device", "rssi": RSSI.intValue, "bonded": false])
  }
  public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    connected = peripheral
    peripheral.delegate = self
    peripheral.discoverServices([serviceId])
  }
  public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    sendEvent("bleState", ["state": "connect_failed", "message": error?.localizedDescription ?? "BLE connection failed"])
  }
  public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    if connected?.identifier == peripheral.identifier { connected = nil; writeCharacteristic = nil; pendingWriteId = nil }
    sendEvent("bleState", ["state": "disconnected", "id": peripheral.identifier.uuidString])
  }
  public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == serviceId }) else { return }
    peripheral.discoverCharacteristics([dataId], for: service)
  }
  public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard error == nil, let characteristic = service.characteristics?.first(where: { $0.uuid == dataId }) else { return }
    writeCharacteristic = characteristic
    maxAttPayloadBytes = peripheral.maximumWriteValueLength(for: .withResponse)
    peripheral.setNotifyValue(true, for: characteristic)
  }
  public func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
    guard characteristic.uuid == dataId else { return }
    if error == nil && characteristic.isNotifying {
      sendEvent("bleState", ["state": "connected", "id": peripheral.identifier.uuidString,
        "encryptedCharacteristic": true, "maxWriteBytes": maxAttPayloadBytes])
    } else {
      sendEvent("bleState", ["state": "service_unavailable", "id": peripheral.identifier.uuidString])
    }
  }
  public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard error == nil, let value = characteristic.value else { return }
    sendEvent("bleChunk", ["id": peripheral.identifier.uuidString, "data": value.base64EncodedString()])
  }
  public func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
    let writeId = pendingWriteId
    pendingWriteId = nil
    if let writeId { sendEvent("bleWriteAck", ["writeId": writeId, "ok": error == nil, "message": error?.localizedDescription ?? "acknowledged"]) }
  }
  public func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    sendEvent("bleState", ["state": peripheral.state == .poweredOn ? "peripheral_ready" : "peripheral_unavailable"])
  }
  public func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
    guard advertisingRequested else { return }
    guard error == nil else { sendEvent("bleState", ["state": "advertising_failed"]); return }
    peripheral.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [serviceId]])
  }
  public func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    sendEvent("bleState", ["state": error == nil ? "advertising" : "advertising_failed"])
  }
  public func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
    guard characteristic.uuid == dataId else { return }
    subscribedCentral = central
    maxAttPayloadBytes = central.maximumUpdateValueLength
    sendEvent("bleState", ["state": "peripheral_connected", "id": central.identifier.uuidString,
      "encryptedCharacteristic": true, "maxWriteBytes": maxAttPayloadBytes])
  }
  public func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
    if subscribedCentral?.identifier == central.identifier { subscribedCentral = nil }
  }
  public func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
    for request in requests {
      guard request.characteristic.uuid == dataId, let value = request.value, value.count <= 512 else {
        peripheral.respond(to: request, withResult: .unlikelyError); continue
      }
      sendEvent("bleChunk", ["id": request.central.identifier.uuidString, "data": value.base64EncodedString()])
      peripheral.respond(to: request, withResult: .success)
    }
  }
  public func peripheralManagerIsReady(toUpdateSubscribers peripheral: CBPeripheralManager) {
    while !pendingChunks.isEmpty, let notify = notifyCharacteristic {
      if peripheral.updateValue(pendingChunks[0].data, for: notify, onSubscribedCentrals: nil) {
        let writeId = pendingChunks[0].writeId
        pendingChunks.removeFirst()
        sendEvent("bleWriteAck", ["writeId": writeId, "ok": true, "mode": "accepted_by_corebluetooth"])
      } else { break }
    }
  }

  private func createSecureEnclaveKey(alias: String, requireBiometric: Bool) throws -> [String: Any] {
    guard SecureEnclave.isAvailable, alias.range(of: "^[A-Za-z0-9._-]{1,80}$", options: .regularExpression) != nil else { throw NativeError.secureEnclaveUnavailable }
    let tag = Data(("com.exaearn.exapay." + alias).utf8)
    if let existing = findPrivateKey(tag: tag) {
      guard let publicKey = SecKeyCopyPublicKey(existing), let publicData = SecKeyCopyExternalRepresentation(publicKey, nil) as Data? else { throw NativeError.keyUnavailable }
      return ["alias": alias, "publicKeyBase64": publicData.base64EncodedString(),
        "securityLevel": "SECURE_ENCLAVE_LOCAL_UNVERIFIED",
        "applicationBundleId": Bundle.main.bundleIdentifier ?? ""]
    }
    var accessError: Unmanaged<CFError>?
    let flags: SecAccessControlCreateFlags = requireBiometric ? [.privateKeyUsage, .biometryCurrentSet] : [.privateKeyUsage]
    guard let access = SecAccessControlCreateWithFlags(kCFAllocatorDefault, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, flags, &accessError) else { throw NativeError.keyUnavailable }
    let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256, kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
      kSecPrivateKeyAttrs as String: [kSecAttrIsPermanent as String: true, kSecAttrApplicationTag as String: tag, kSecAttrAccessControl as String: access]]
    var error: Unmanaged<CFError>?
    guard let privateKey = SecKeyCreateRandomKey(attributes as CFDictionary, &error),
          let publicKey = SecKeyCopyPublicKey(privateKey),
          let publicData = SecKeyCopyExternalRepresentation(publicKey, nil) as Data? else { throw NativeError.keyUnavailable }
    return ["alias": alias, "publicKeyBase64": publicData.base64EncodedString(),
      "securityLevel": "SECURE_ENCLAVE_LOCAL_UNVERIFIED",
      "applicationBundleId": Bundle.main.bundleIdentifier ?? ""]
  }

  private func signWithSecureEnclave(alias: String, payload: Data) throws -> String {
    let tag = Data(("com.exaearn.exapay." + alias).utf8)
    guard let key = findPrivateKey(tag: tag) else { throw NativeError.keyUnavailable }
    var error: Unmanaged<CFError>?
    guard let signature = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, payload as CFData, &error) as Data? else { throw NativeError.signingFailed }
    return signature.base64EncodedString()
  }

  private func findPrivateKey(tag: Data) -> SecKey? {
    let query: [String: Any] = [kSecClass as String: kSecClassKey, kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrApplicationTag as String: tag, kSecReturnRef as String: true]
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
    return (result as! SecKey)
  }
}

private enum NativeError: Error {
  case bluetoothUnavailable, peerUnavailable, invalidChunk, secureEnclaveUnavailable, keyUnavailable, signingFailed
  case appAttestUnsupported, appAttestFailed, invalidPayload
}

private extension Data {
  init?(base64URLEncoded value: String) {
    guard value.range(of: "^[A-Za-z0-9_-]+$", options: .regularExpression) != nil else { return nil }
    let normalized = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    self.init(base64Encoded: normalized + String(repeating: "=", count: (4 - normalized.count % 4) % 4))
  }
}
