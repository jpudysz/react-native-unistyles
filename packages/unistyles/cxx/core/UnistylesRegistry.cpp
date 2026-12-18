#include "UnistylesRegistry.h"
#include "UnistylesState.h"
#include "NativeProps.h"

using namespace margelo::nitro::unistyles;
using namespace facebook;
using namespace facebook::react;

// lives in runtime's global object, so it's destroyed together with the runtime
struct core::UnistylesRegistry::RuntimeGuard: public jsi::NativeState {
    static constexpr auto GLOBAL_NAME = "__unistylesRuntimeGuard";

    explicit RuntimeGuard(uint64_t generation): generation{generation} {}

    ~RuntimeGuard() override {
        core::UnistylesRegistry::get().releaseOwnedState(this->generation);
    }

    const uint64_t generation;
};

void core::UnistylesRegistry::registerTheme(UnistylesState& state, std::string name, jsi::Value& theme) {
    state._jsThemes.emplace(name, std::move(theme));
    state._registeredThemeNames.push_back(name);
}

void core::UnistylesRegistry::registerBreakpoints(UnistylesState& state, std::vector<std::pair<std::string, double>>& sortedBreakpoints) {
    state._sortedBreakpointPairs = std::move(sortedBreakpoints);
}

void core::UnistylesRegistry::setPrefersAdaptiveThemes(UnistylesState& state, bool prefersAdaptiveThemes) {
    state._prefersAdaptiveThemes = prefersAdaptiveThemes;
}

void core::UnistylesRegistry::setInitialThemeName(UnistylesState& state, std::string themeName) {
    state._initialThemeName = themeName;
}

std::weak_ptr<core::UnistylesState> core::UnistylesRegistry::createState(uint64_t generation) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);
    auto it = this->_ownedStates.find(generation);

    if (it == this->_ownedStates.end()) {
        return {};
    }

    it->second.state = std::make_shared<UnistylesState>();

    return it->second.state;
}

void core::UnistylesRegistry::updateTheme(jsi::Runtime& rt, UnistylesState& state, std::string& themeName, jsi::Function&& callback) {
    auto it = state._jsThemes.find(themeName);

    helpers::assertThat(rt, it != state._jsThemes.end(), "Unistyles: You're trying to update theme '" + themeName + "' but it wasn't registered.");

    auto result = callback.call(rt, it->second);

    helpers::assertThat(rt, result.isObject(), "Unistyles: Returned theme is not an object. Please check your updateTheme function.");

    it->second = result.asObject(rt);
}

void core::UnistylesRegistry::linkShadowNodeWithUnistyle(
    jsi::Runtime& rt,
    uint64_t generation,
    const std::shared_ptr<const ShadowNodeFamily>& shadowNodeFamily,
    std::vector<std::shared_ptr<UnistyleData>>& unistylesData,
    std::optional<folly::dynamic> initialScopedUpdate
) {
    // released after unlocking, so a family destructor never runs within the lock
    ReleasedFamilies releasedFamilies;
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);

    if (!this->isCurrent(generation)) {
        return;
    }

    this->trafficController.withLock([this, &unistylesData, &shadowNodeFamily, &initialScopedUpdate, &releasedFamilies](){
        auto family = shadowNodeFamily.get();
        auto it = this->_shadowRegistry.find(family);

        // Clear suspension state if this family was previously suspended
        // native props stay, they hold values from theme changes that React doesn't know about
        if (it != this->_shadowRegistry.end() && it->second.isSuspended) {
            // Clear old registry entries to prevent stale UnistyleData accumulation
            // and any stale traffic controller entry (e.g. from a theme change during suspension)
            this->forgetFamilyUnsafe(family, releasedFamilies);
        }

        auto& linkedFamily = this->_shadowRegistry[family];

        linkedFamily.family = shadowNodeFamily;
        linkedFamily.unistyles.insert(linkedFamily.unistyles.end(), unistylesData.begin(), unistylesData.end());

        // Required for scoped themes to apply on initial mount
        if (initialScopedUpdate.has_value()) {
            this->trafficController.setUpdate(shadowNodeFamily, std::move(*initialScopedUpdate));
        }

        // families unmounted without unlink (eg. while frozen) are pinned by us only
        // sweep them once the registry doubles, so it's amortized O(1) per link
        if (this->_shadowRegistry.size() >= this->_sweepThreshold) {
            this->sweepUnownedFamiliesUnsafe(releasedFamilies);
            this->_sweepThreshold = std::max(MIN_SWEEP_THRESHOLD, this->_shadowRegistry.size() * 2);
        }
    });
}

bool core::UnistylesRegistry::isOwnedOnlyByUnistyles(const LinkedFamily& linkedFamily) noexcept {
    // shadow nodes own their family, so if nothing but our pin owns it, the family is not part of any
    // shadow tree anymore. React Native can't get it back, as it only keeps weak references beside shadow nodes
    return linkedFamily.family.use_count() == 1;
}

void core::UnistylesRegistry::forgetFamilyUnsafe(const ShadowNodeFamily* shadowNodeFamily, ReleasedFamilies& releasedFamilies) {
    auto it = this->_shadowRegistry.find(shadowNodeFamily);

    if (it != this->_shadowRegistry.end()) {
        releasedFamilies.emplace_back(std::move(it->second.family));
        this->_shadowRegistry.erase(it);
    }

    if (auto pendingFamily = this->trafficController.removeShadowNode(shadowNodeFamily)) {
        releasedFamilies.emplace_back(std::move(pendingFamily));
    }
}

void core::UnistylesRegistry::sweepUnownedFamiliesUnsafe(ReleasedFamilies& releasedFamilies) {
    std::vector<const ShadowNodeFamily*> unownedFamilies;

    for (const auto& [family, linkedFamily] : this->_shadowRegistry) {
        if (isOwnedOnlyByUnistyles(linkedFamily)) {
            unownedFamilies.emplace_back(family);
        }
    }

    for (const auto* family : unownedFamilies) {
        this->forgetFamilyUnsafe(family, releasedFamilies);
    }
}

void core::UnistylesRegistry::removeDuplicatedUnistyles(const ShadowNodeFamily *shadowNodeFamily, std::vector<core::Unistyle::Shared>& unistyles) {
    auto it = this->_shadowRegistry.find(shadowNodeFamily);

    if (it == this->_shadowRegistry.end()) {
        return;
    }

    auto& targetFamilyUnistyles = it->second.unistyles;

    unistyles.erase(
        std::remove_if(
            unistyles.begin(),
            unistyles.end(),
            [&targetFamilyUnistyles](const core::Unistyle::Shared& unistyle) {
                return std::any_of(
                    targetFamilyUnistyles.begin(),
                    targetFamilyUnistyles.end(),
                    [&unistyle](const std::shared_ptr<core::UnistyleData>& data) {
                        return data->unistyle == unistyle;
                    }
                );
            }
        ),
        unistyles.end()
    );
}

void core::UnistylesRegistry::unlinkShadowNodeWithUnistyles(const ShadowNodeFamily* shadowNodeFamily) {
    ReleasedFamilies releasedFamilies;

    this->trafficController.withLock([this, shadowNodeFamily, &releasedFamilies](){
        this->forgetFamilyUnsafe(shadowNodeFamily, releasedFamilies);
    });
}

void core::UnistylesRegistry::suspendShadowNode(const ShadowNodeFamily* shadowNodeFamily) {
    this->trafficController.withLock([this, shadowNodeFamily](){
        auto it = this->_shadowRegistry.find(shadowNodeFamily);

        if (it != this->_shadowRegistry.end()) {
            it->second.isSuspended = true;
        }
    });
}

bool core::UnistylesRegistry::isSuspended(const ShadowNodeFamily* family) const noexcept {
    auto it = this->_shadowRegistry.find(family);

    return it != this->_shadowRegistry.end() && it->second.isSuspended;
}

bool core::UnistylesRegistry::hasUpdatesWhileSuspended(const ShadowNodeFamily* family) {
    return this->trafficController.withLock([this, family](){
        auto it = this->_shadowRegistry.find(family);

        return it != this->_shadowRegistry.end() && it->second.hasUpdatesWhileSuspended;
    });
}

std::shared_ptr<core::StyleSheet> core::UnistylesRegistry::addStyleSheet(jsi::Runtime& rt, uint64_t generation, core::StyleSheetType type, jsi::Object&& rawValue) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);
    auto it = this->_ownedStates.find(generation);

    // only a destroyed runtime has no state, so there is nothing to register it in
    if (it == this->_ownedStates.end()) {
        return std::make_shared<core::StyleSheet>(0, type, std::move(rawValue));
    }

    int tag = it->second.nextStyleSheetTag++;

    auto sheet = std::make_shared<core::StyleSheet>(tag, type, std::move(rawValue));
    it->second.styleSheets[tag] = sheet;

    return sheet;
}

core::DependencyMap core::UnistylesRegistry::buildDependencyMap(std::vector<UnistyleDependency>& deps) {
    core::DependencyMap dependencyMap;

    std::unordered_set<UnistyleDependency> uniqueDependencies(deps.begin(), deps.end());
    ReleasedFamilies releasedFamilies;

    // families stay pinned by the registry until the shadow tree update is committed
    this->trafficController.withLock([this, &dependencyMap, &uniqueDependencies, &releasedFamilies](){
        // we iterate whole registry anyway, so it's a free moment to drop families unmounted without unlink
        this->sweepUnownedFamiliesUnsafe(releasedFamilies);

        for (const auto& [family, linkedFamily] : this->_shadowRegistry) {
            bool hasAnyOfDependencies = false;

            // Check if any dependency matches
            for (const auto& unistyleData : linkedFamily.unistyles) {
                for (const auto& dep : unistyleData->unistyle->dependencies) {
                    if (uniqueDependencies.count(dep)) {
                        hasAnyOfDependencies = true;
                        break;
                    }
                }

                if (hasAnyOfDependencies) {
                    break;
                };
            }

            if (!hasAnyOfDependencies) {
                continue;
            }

            dependencyMap[family].insert(
                dependencyMap[family].end(),
                linkedFamily.unistyles.begin(),
                linkedFamily.unistyles.end()
            );
        }
    });

    return dependencyMap;
}

void core::UnistylesRegistry::queueShadowLeafUpdatesUnsafe(shadow::ShadowLeafUpdates& updates, bool shouldTrackDependencies) {
    for (auto& [family, props] : updates) {
        auto it = this->_shadowRegistry.find(family);

        // family was unlinked in the meantime, there is nothing to update
        if (it == this->_shadowRegistry.end()) {
            continue;
        }

        if (shouldTrackDependencies && !this->trafficController.hasUpdate(family) && shadow::hasCommittedNativeProps(family, props)) {
            continue;
        }

        if (it->second.isSuspended) {
            it->second.hasUpdatesWhileSuspended = true;
        }

        this->trafficController.setUpdate(it->second.family, std::move(props));
    }
}

std::vector<std::shared_ptr<core::StyleSheet>>core::UnistylesRegistry::getStyleSheetsToRefresh(uint64_t generation, std::vector<UnistyleDependency>& unistylesDependencies) {
    std::vector<std::shared_ptr<core::StyleSheet>> stylesheetsToRefresh;
    std::unordered_set<UnistyleDependency> depSet(
        unistylesDependencies.begin(),
        unistylesDependencies.end()
    );

    bool themeDidChange = depSet.count(UnistyleDependency::THEME) > 0;
    bool runtimeDidChange = (themeDidChange && depSet.size() > 1) || !depSet.empty();

    if (!themeDidChange && !runtimeDidChange) {
        return stylesheetsToRefresh;
    }

    auto hasMatchingDependency = [&depSet](const auto& unistyles) {
        for (const auto& [_, unistyle] : unistyles) {
            for (const auto& dep : unistyle->dependencies) {
                if (depSet.count(dep)) {
                    return true;
                }
            }
        }

        return false;
    };

    std::lock_guard<std::mutex> lock(this->_ownershipMutex);
    auto it = this->_ownedStates.find(generation);

    if (it == this->_ownedStates.end()) {
        return stylesheetsToRefresh;
    }

    for (const auto& [_, styleSheet] : it->second.styleSheets) {
        if (styleSheet->type == StyleSheetType::ThemableWithMiniRuntime || styleSheet->type == StyleSheetType::Static) {
            if (hasMatchingDependency(styleSheet->unistyles)) {
                stylesheetsToRefresh.emplace_back(styleSheet);
            }
        }

        if (styleSheet->type == StyleSheetType::Themable && (themeDidChange || hasMatchingDependency(styleSheet->unistyles))) {
            stylesheetsToRefresh.emplace_back(styleSheet);
        }
    }

    return stylesheetsToRefresh;
}

core::Unistyle::Shared core::UnistylesRegistry::getUnistyleById(uint64_t generation, std::string unistyleID) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);
    auto it = this->_ownedStates.find(generation);

    if (it == this->_ownedStates.end()) {
        return nullptr;
    }

    for (auto& pair: it->second.styleSheets) {
        auto [_, stylesheet] = pair;

        for (auto unistylePair: stylesheet->unistyles) {
            auto [_, unistyle] = unistylePair;

            if (unistyle->unid == unistyleID) {
                return unistyle;
            }
        }
    }

    return nullptr;
}

const std::optional<std::string> core::UnistylesRegistry::getScopedTheme(uint64_t generation) {
    // scope is set by the owner, so it means nothing to other runtimes
    return this->isCurrent(generation)
        ? this->_scopedTheme
        : std::nullopt;
}

void core::UnistylesRegistry::setScopedTheme(std::optional<std::string> themeName) {
    this->_scopedTheme = std::move(themeName);
}

uint64_t core::UnistylesRegistry::takeOwnership(jsi::Runtime& rt) {
    auto global = rt.global();

    // bindings were already installed in this runtime
    if (global.hasProperty(rt, RuntimeGuard::GLOBAL_NAME)) {
        return global.getPropertyAsObject(rt, RuntimeGuard::GLOBAL_NAME).getNativeState<RuntimeGuard>(rt)->generation;
    }

    uint64_t generation;

    {
        std::lock_guard<std::mutex> lock(this->_ownershipMutex);

        // previous owner may still run JS, so it keeps its state
        this->parkOwnerUnsafe();
        generation = ++this->_lastGeneration;
        this->_ownedStates[generation];
        this->_generation.store(generation);
    }

    jsi::Object guard(rt);
    jsi::Object descriptor(rt);

    guard.setNativeState(rt, std::make_shared<RuntimeGuard>(generation));
    descriptor.setProperty(rt, "value", guard);

    // not writable nor configurable, so nothing but the runtime's teardown can destroy it
    global.getPropertyAsObject(rt, "Object").getPropertyAsFunction(rt, "defineProperty").call(rt, global, RuntimeGuard::GLOBAL_NAME, descriptor);

    return generation;
}

void core::UnistylesRegistry::resignOwnership(uint64_t generation) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);

    if (this->isCurrent(generation)) {
        this->parkOwnerUnsafe();
    }
}

void core::UnistylesRegistry::releaseOwnedState(uint64_t generation) {
    // declared before the lock, so jsi values and pins are released after unlocking
    OwnedState releasedState;

    {
        std::lock_guard<std::mutex> lock(this->_ownershipMutex);

        // runtime may be destroyed without invalidating the module
        if (this->isCurrent(generation)) {
            this->parkOwnerUnsafe();
        }

        if (auto node = this->_ownedStates.extract(generation)) {
            releasedState = std::move(node.mapped());
        }
    }

    for (auto& [_, styleSheet] : releasedState.styleSheets) {
        styleSheet->unistyles.clear();
    }
}

void core::UnistylesRegistry::parkOwnerUnsafe() {
    auto owner = this->_ownedStates.find(this->_generation.load());

    if (owner == this->_ownedStates.end()) {
        return;
    }

    this->trafficController.withLock([this, &ownedState = owner->second](){
        ownedState.shadowRegistry = std::exchange(this->_shadowRegistry, {});
        ownedState.updates = this->trafficController.takeUpdates();
        this->_sweepThreshold = MIN_SWEEP_THRESHOLD;
    });

    this->_scopedTheme = std::nullopt;
    this->_committedInstanceHandles.clear();
    this->_generation.store(0);
}

std::vector<core::LinkedFamilySnapshot> core::UnistylesRegistry::getLinkedFamiliesSnapshot() {
    std::vector<LinkedFamilySnapshot> snapshot;

    this->trafficController.withLock([this, &snapshot](){
        snapshot.reserve(this->_shadowRegistry.size());

        for (const auto& [_, linkedFamily] : this->_shadowRegistry) {
            const bool isOwnedOnlyByUnistyles = this->isOwnedOnlyByUnistyles(linkedFamily);

            snapshot.push_back({linkedFamily.family, linkedFamily.unistyles, linkedFamily.isSuspended, isOwnedOnlyByUnistyles});
        }
    });

    return snapshot;
}

size_t core::UnistylesRegistry::getPendingUpdatesCount() {
    return this->trafficController.withLock([this](){
        return this->trafficController.getUpdatesCount();
    });
}

void core::UnistylesRegistry::addCommittedInstanceHandles(uint64_t generation, std::vector<InstanceHandle::Shared>&& instanceHandles) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);

    // runtime was replaced during the commit, its handles can't outlive it
    if (!this->isCurrent(generation)) {
        return;
    }

    if (this->_committedInstanceHandles.empty()) {
        this->_committedInstanceHandles = std::move(instanceHandles);

        return;
    }

    this->_committedInstanceHandles.insert(
        this->_committedInstanceHandles.end(),
        std::make_move_iterator(instanceHandles.begin()),
        std::make_move_iterator(instanceHandles.end())
    );
}

std::vector<InstanceHandle::Shared> core::UnistylesRegistry::takeCommittedInstanceHandles(uint64_t generation) {
    std::lock_guard<std::mutex> lock(this->_ownershipMutex);

    // runtime was replaced, the handles belong to the next one
    if (!this->isCurrent(generation)) {
        return {};
    }

    return std::exchange(this->_committedInstanceHandles, {});
}
