Pod::Spec.new do |s|
  s.name             = 'PspNativeRuntime'
  s.version          = '0.1.0'
  s.summary          = 'Native PSPBlocks PBP and optional runtime bridges'
  s.description      = 'Validates and stages PBP files and optionally links native runtime cores.'
  s.author           = 'PSPBlocks-M contributors'
  s.homepage         = 'https://github.com/Macint128/PSPBlocks-M'
  s.platforms        = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source           = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  vendored_frameworks = []
  compilation_conditions = ['$(inherited)']

  ppsspp_xcframework = File.expand_path('../../../.native-build/ppsspp/PPSSPPCore.xcframework', __dir__)
  if Dir.exist?(ppsspp_xcframework)
    vendored_frameworks << ppsspp_xcframework
    compilation_conditions << 'PSPBLOCKS_HAS_PPSSPP_CORE'
  end

  ish_core_paths = %w[libish libish_emu libfakefs].map do |name|
    File.expand_path("../../../.native-build/ish/#{name}.xcframework", __dir__)
  end
  if ish_core_paths.all? { |path| Dir.exist?(path) }
    vendored_frameworks.concat(ish_core_paths)
    compilation_conditions << 'PSPBLOCKS_HAS_ISH_LINUX_CORE'
  end

  sdk_resource_paths = %w[alpine-pspdev-x86.tar.gz manifest.json].map do |name|
    File.expand_path("../../../sdk/ish/#{name}", __dir__)
  end
  if sdk_resource_paths.all? { |path| File.file?(path) }
    s.resource_bundles = { 'PspDevIsh' => sdk_resource_paths }
  end

  s.vendored_frameworks = vendored_frameworks unless vendored_frameworks.empty?
  s.pod_target_xcconfig = s.pod_target_xcconfig.merge(
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => compilation_conditions.join(' ')
  )
  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
