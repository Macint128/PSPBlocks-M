Pod::Spec.new do |s|
  s.name           = 'PspNativeRuntime'
  s.version        = '0.1.0'
  s.summary        = 'Native PSPBlocks PBP staging bridge'
  s.description    = 'Validates and stages PBP files for a future embedded PSP runtime.'
  s.author         = 'PSPBlocks-M contributors'
  s.homepage       = 'https://github.com/Macint128/PSPBlocks-M'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
