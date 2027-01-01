Pod::Spec.new do |s|
  s.name           = 'StoreAge'
  s.version        = '1.0.0'
  s.summary        = 'The age range of the App Store account, where a law applies'
  s.description    = 'Asks Apple for the age range of the account, only where Apple says that a law applies.'
  s.license        = 'Proprietary'
  s.author         = 'TGP Fitness'
  s.homepage       = 'https://app.trygrowthproject.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # iOS 26 has this framework, older phones do not: weak, or the app would not open there.
  s.weak_frameworks = 'DeclaredAgeRange'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
