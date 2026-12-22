Pod::Spec.new do |s|
  s.name           = 'PlaybackAbilities'
  s.version        = '0.1.0'
  s.summary        = 'What this Apple TV decodes, for the device profile sent to Jellyfin'
  s.license        = 'MPL-2.0'
  s.author         = 'ZonTV'
  s.homepage       = 'https://jellyfin.org'
  s.platforms      = { :tvos => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreMedia', 'VideoToolbox'

  s.source_files = '**/*.swift'
end
