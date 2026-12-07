#pragma once

#include <ReactCommon/BindingsInstallerHolder.h>
#include <react/renderer/scheduler/Scheduler.h>
#include "UnistylesRegistry.h"
#include <fbjni/fbjni.h>
#include <react/fabric/Binding.h>
#include "NativePlatform.h"

namespace margelo::nitro::unistyles {

using namespace facebook;
using namespace facebook::react;

struct UnistylesModule : public jni::HybridClass<UnistylesModule> {
    static constexpr auto kJavaDescriptor = "Lcom/unistyles/UnistylesModule;";

    explicit UnistylesModule(
        jni::alias_ref<jhybridobject> jThis,
        jni::alias_ref<JHybridNativePlatformSpec::JavaPart> nativePlatform
    );

    static void registerNatives();
    static jni::local_ref<jhybriddata> initHybrid(
        jni::alias_ref<jhybridobject> jThis,
        jni::alias_ref<JHybridNativePlatformSpec::JavaPart> nativePlatform
    );
    static void invalidateNative(jni::alias_ref<jhybridobject> jThis) {
        auto* self = jThis->cthis();

        // state is kept until the runtime is destroyed, as it may still run JS
        core::UnistylesRegistry::get().resignOwnership(self->_generation);
    }

    static jni::local_ref<BindingsInstallerHolder::javaobject> getBindingsInstaller(jni::alias_ref<UnistylesModule::javaobject> jThis);

private:
    std::shared_ptr<HybridNativePlatformSpec> _nativePlatform;
    uint64_t _generation = 0;
};

}
