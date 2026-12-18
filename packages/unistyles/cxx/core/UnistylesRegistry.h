#pragma once

#include "set"
#include <atomic>
#include <mutex>
#include <jsi/jsi.h>
#include <folly/dynamic.h>
#include <react/renderer/uimanager/UIManager.h>
#include <unordered_map>
#include <unordered_set>
#include "Breakpoints.h"
#include "StyleSheetRegistry.h"
#include "StyleSheet.h"
#include "Unistyle.h"
#include "UnistyleData.h"
#include "ShadowTrafficController.h"

namespace margelo::nitro::unistyles::core {

struct UnistylesState;

using namespace facebook;
using namespace facebook::react;

using DependencyMap = std::unordered_map<const ShadowNodeFamily*, std::vector<std::shared_ptr<UnistyleData>>>;

struct LinkedFamily {
    std::shared_ptr<const ShadowNodeFamily> family;
    std::vector<std::shared_ptr<UnistyleData>> unistyles;
    bool isSuspended = false;
    bool hasUpdatesWhileSuspended = false;
};

struct LinkedFamilySnapshot {
    std::shared_ptr<const ShadowNodeFamily> family;
    std::vector<std::shared_ptr<UnistyleData>> unistyles;
    bool isSuspended = false;
    bool isOwnedOnlyByUnistyles = false;
};

struct UnistylesRegistry: public StyleSheetRegistry {
    static UnistylesRegistry& get();

    UnistylesRegistry(const UnistylesRegistry&) = delete;
    UnistylesRegistry(const UnistylesRegistry&&) = delete;

    void registerTheme(UnistylesState& state, std::string name, jsi::Value& theme);
    void registerBreakpoints(UnistylesState& state, std::vector<std::pair<std::string, double>>& sortedBreakpoints);
    void setPrefersAdaptiveThemes(UnistylesState& state, bool prefersAdaptiveThemes);
    void setInitialThemeName(UnistylesState& state, std::string themeName);
    void updateTheme(jsi::Runtime& rt, UnistylesState& state, std::string& themeName, jsi::Function&& callback);

    std::weak_ptr<UnistylesState> createState(uint64_t generation);
    std::vector<std::shared_ptr<core::StyleSheet>> getStyleSheetsToRefresh(uint64_t generation, std::vector<UnistyleDependency>& unistylesDependencies);
    void linkShadowNodeWithUnistyle(jsi::Runtime& rt, uint64_t generation, const std::shared_ptr<const ShadowNodeFamily>& shadowNodeFamily, std::vector<std::shared_ptr<UnistyleData>>& unistylesData, std::optional<folly::dynamic> initialScopedUpdate = std::nullopt);
    void unlinkShadowNodeWithUnistyles(const ShadowNodeFamily*);
    void suspendShadowNode(const ShadowNodeFamily*);
    bool isSuspended(const ShadowNodeFamily*) const noexcept;
    bool hasUpdatesWhileSuspended(const ShadowNodeFamily*);
    std::shared_ptr<core::StyleSheet> addStyleSheet(jsi::Runtime& rt, uint64_t generation, core::StyleSheetType type, jsi::Object&& rawValue);
    DependencyMap buildDependencyMap(std::vector<UnistyleDependency>& deps);
    // call it only within trafficController.withLock!
    void queueShadowLeafUpdatesUnsafe(shadow::ShadowLeafUpdates& updates, bool shouldTrackDependencies);
    shadow::ShadowTrafficController trafficController{};
    const std::optional<std::string> getScopedTheme(uint64_t generation);
    void removeDuplicatedUnistyles(const ShadowNodeFamily* shadowNodeFamily, std::vector<core::Unistyle::Shared>& unistyles);
    void setScopedTheme(std::optional<std::string> themeName);
    core::Unistyle::Shared getUnistyleById(uint64_t generation, std::string unistyleID);
    std::vector<LinkedFamilySnapshot> getLinkedFamiliesSnapshot();
    size_t getPendingUpdatesCount();
    void addCommittedInstanceHandles(uint64_t generation, std::vector<InstanceHandle::Shared>&& instanceHandles);
    std::vector<InstanceHandle::Shared> takeCommittedInstanceHandles(uint64_t generation);

    // newest installed runtime owns the registry, generation 0 means no owner
    // every runtime keeps its own state until React Native destroys it, as it may run JS up to that point
    uint64_t takeOwnership(jsi::Runtime& rt);
    // module was invalidated, React Native will destroy the runtime soon
    void resignOwnership(uint64_t generation);

    inline bool isCurrent(uint64_t generation) const noexcept {
        return generation != 0 && generation == this->_generation.load();
    }

private:
    using ReleasedFamilies = std::vector<std::shared_ptr<const ShadowNodeFamily>>;

    // lives in runtime's global object, so it's destroyed together with the runtime
    struct RuntimeGuard;

    struct OwnedState {
        // kept here while the runtime doesn't own the registry
        std::unordered_map<const ShadowNodeFamily*, LinkedFamily> shadowRegistry;
        shadow::PinnedShadowLeafUpdates updates;
        // jsi values, accessed only from the runtime's thread
        std::unordered_map<int, std::shared_ptr<core::StyleSheet>> styleSheets;
        std::shared_ptr<UnistylesState> state;
        int nextStyleSheetTag = 0;
    };

    UnistylesRegistry() = default;

    // runtime was destroyed, so nothing can use its state anymore
    void releaseOwnedState(uint64_t generation);

    // call it only within _ownershipMutex!
    // destructs nothing, so it can run on any thread
    void parkOwnerUnsafe();

    // call it only within trafficController.withLock!
    // pins are moved to releasedFamilies, so they can be released after unlocking
    void forgetFamilyUnsafe(const ShadowNodeFamily* shadowNodeFamily, ReleasedFamilies& releasedFamilies);
    void sweepUnownedFamiliesUnsafe(ReleasedFamilies& releasedFamilies);

    // React Native doesn't own the family anymore, it was unmounted without unlink
    static bool isOwnedOnlyByUnistyles(const LinkedFamily& linkedFamily) noexcept;

    static constexpr size_t MIN_SWEEP_THRESHOLD = 64;

    // lock order is _ownershipMutex -> trafficController, never call JS within
    std::mutex _ownershipMutex;
    std::atomic<uint64_t> _generation{0};
    uint64_t _lastGeneration = 0;
    // one per runtime that wasn't destroyed yet
    std::unordered_map<uint64_t, OwnedState> _ownedStates{};
    std::optional<std::string> _scopedTheme{};
    std::unordered_map<const ShadowNodeFamily*, LinkedFamily> _shadowRegistry{};
    size_t _sweepThreshold = MIN_SWEEP_THRESHOLD;
    std::vector<InstanceHandle::Shared> _committedInstanceHandles{};
};

inline UnistylesRegistry& UnistylesRegistry::get() {
    static UnistylesRegistry cache;

    return cache;
}

}
