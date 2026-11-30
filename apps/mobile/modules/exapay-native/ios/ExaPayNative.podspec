Pod::Spec.new do |s|
  s.name           = 'ExaPayNative'
  s.version        = '1.0.0'
  s.summary        = 'SIMUSDT-only ExaPay BLE and platform security adapter'
  s.description    = 'Bonded BLE transport and platform key operations. Hardware claims remain server-verified.'
  s.author         = 'ExaEarn'
  s.homepage       = 'https://exaearn.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.0' }
  s.source         = { :git => 'https://github.com/ExaEarn/ExaEarn-app.git', :tag => s.version.to_s }
  s.static_framework = true
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreBluetooth', 'CryptoKit', 'DeviceCheck', 'Security', 'LocalAuthentication'
end
