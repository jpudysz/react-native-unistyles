#if os(iOS)

import Foundation
import Combine
import NitroModules

typealias CxxDependencyListener = (Array<UnistyleDependency>, UnistylesNativeMiniRuntime) -> Void
typealias CxxImeListener = (UnistylesNativeMiniRuntime) -> Void

// Runs UIKit reads on the main thread for callers on the JS thread. React Native's main thread can block on the JS
// thread (synchronous event beats, more frequent since 0.89), so DispatchQueue.main.sync deadlocks there.
// RCTUnsafeExecuteOnMainQueueSync goes through React Native's main queue coordinator, which runs this work
// while the main thread waits for the JS thread
private func runOnMainThreadSync<T>(_ work: () -> T) -> T {
    if Thread.isMainThread {
        return work()
    }

    return withoutActuallyEscaping(work) { work in
        var result: T?

        RCTUnsafeExecuteOnMainQueueSync {
            result = work()
        }

        return result!
    }
}

class NativeIOSPlatform: HybridNativePlatformSpec {
    var miniRuntime: UnistylesNativeMiniRuntime?
    var keyboardAnimation = KeyboardAnimation()
    var cancellables = Set<AnyCancellable>()

    var dependencyListeners: Array<CxxDependencyListener> = []
    var imeListeners: Array<CxxImeListener> = []
    var interfaceStyle: UIUserInterfaceStyle?

    override init() {
        super.init()
        
        self.miniRuntime = self.buildMiniRuntime()

        setupPlatformListeners()
        setupKeyboardListeners()
    }

    deinit {
        removePlatformListeners()
        removeKeyboardListeners()
    }

    func getMiniRuntime() -> UnistylesNativeMiniRuntime {
        return self.miniRuntime!
    }

    func buildMiniRuntime() -> UnistylesNativeMiniRuntime {
        let orientation = self.getOrientation()

        return UnistylesNativeMiniRuntime(
            colorScheme: self.getColorScheme(),
            screen: self.getScreenDimensions(),
            contentSizeCategory: self.getContentSizeCategory(),
            insets: self.getInsets(),
            pixelRatio: self.getPixelRatio(),
            fontScale: self.getFontScale(),
            rtl: self.getPrefersRtlDirection(),
            statusBar: self.getStatusBarDimensions(),
            navigationBar: self.getNavigationBarDimensions(),
            isPortrait: orientation == .portrait,
            isLandscape: orientation == .landscape
        )
    }

    func getColorScheme() -> ColorScheme {
        func getColorSchemeFn() -> ColorScheme {
            let interfaceStyle = self.interfaceStyle ?? (RCTKeyWindow()?.traitCollection ?? UIScreen.main.traitCollection).userInterfaceStyle

            switch (interfaceStyle) {
            case .dark:
                return ColorScheme.dark
            case .light:
                return ColorScheme.light
            case .unspecified:
                return ColorScheme.unspecified
            default:
                return ColorScheme.unspecified
            }
        }

        return runOnMainThreadSync(getColorSchemeFn)
    }

    func getFontScale() -> Double {
        func getFontScaleFn() -> Double {
            let contentSizeCategory = UIApplication.shared.preferredContentSizeCategory
            let defaultMultiplier: CGFloat = 17.0

            switch contentSizeCategory {
            case .extraExtraExtraLarge:
                return 23.0 / defaultMultiplier
            case .extraExtraLarge:
                return 21.0 / defaultMultiplier
            case .extraLarge:
                return 19.0 / defaultMultiplier
            case .large:
                return 17.0 / defaultMultiplier
            case .medium:
                return 16.0 / defaultMultiplier
            case .small:
                return 15.0 / defaultMultiplier
            case .extraSmall:
                return 14.0 / defaultMultiplier
            case .accessibilityMedium:
                return 29.0 / defaultMultiplier
            case .accessibilityLarge:
                return 33.0 / defaultMultiplier
            case .accessibilityExtraLarge:
                return 40.0 / defaultMultiplier
            case .accessibilityExtraExtraLarge:
                return 47.0 / defaultMultiplier
            case .accessibilityExtraExtraExtraLarge:
                return 53.0 / defaultMultiplier
            default:
                return 1.0
            }
        }

        return runOnMainThreadSync(getFontScaleFn)
    }

    func getScreenDimensions() -> Dimensions {
        func getScreenDimensionsFn() -> Dimensions {
            guard let presentedViewController = RCTPresentedViewController(),
                  let windowFrame = presentedViewController.view.window?.frame else {
                
                // when user goes to background RCTPresentedViewController is not available, try to get last known value
                if let cachedRuntime = self.miniRuntime, UIApplication.shared.applicationState == .background {
                    return cachedRuntime.screen;
                }
                
                // when the app is launched in the background there is no foreground window yet, fall back to the screen
                let screenSize = UIScreen.main.bounds.size

                return Dimensions(width: screenSize.width, height: screenSize.height)
            }

            let width = windowFrame.size.width
            let height = windowFrame.size.height

            return Dimensions(width: width, height: height)
        }

        return runOnMainThreadSync(getScreenDimensionsFn)
    }

    func getOrientation() -> Orientation {
        let screenDimensions = getScreenDimensions()

        if (screenDimensions.width > screenDimensions.height) {
            return Orientation.landscape
        }

        return Orientation.portrait
    }

    func getContentSizeCategory() -> String {
        func getContentSizeCategoryFn() -> String {
            let contentSizeCategory = UIApplication.shared.preferredContentSizeCategory

            switch contentSizeCategory {
            case .extraExtraExtraLarge:
                return "xxxLarge"
            case .extraExtraLarge:
                return "xxLarge"
            case .extraLarge:
                return "xLarge"
            case .large:
                return "Large"
            case .medium:
                return "Medium"
            case .small:
                return "Small"
            case .extraSmall:
                return "xSmall"
            case .accessibilityMedium:
                return "accessibilityMedium"
            case .accessibilityLarge:
                return "accessibilityLarge"
            case .accessibilityExtraLarge:
                return "accessibilityExtraLarge"
            case .accessibilityExtraExtraLarge:
                return "accessibilityExtraExtraLarge"
            case .accessibilityExtraExtraExtraLarge:
                return "accessibilityExtraExtraExtraLarge"
            default:
                return "unspecified"
            }
        }

        return runOnMainThreadSync(getContentSizeCategoryFn)
    }

    func getMainWindow() -> UIWindow? {
        guard let mainWindow = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .flatMap({ $0.windows })
            .first(where: { $0.isKeyWindow }) else {
            return nil
        }

        return mainWindow
    }

    // todo handle IME animation
    func getInsets() -> Insets {
        func getInsetsFn() -> Insets {
            guard let window = getMainWindow() else {
                // this should never happen, but it's better to return zeros
                return Insets(top: 0, bottom: 0, left: 0, right: 0, ime: 0)
            }

            let safeArea = window.safeAreaInsets

            return Insets(
                top: safeArea.top,
                bottom: safeArea.bottom,
                left: safeArea.left,
                right: safeArea.right,
                ime: keyboardAnimation.animatedImeInset
            )
        }

        return runOnMainThreadSync(getInsetsFn)
    }

    func getPrefersRtlDirection() -> Bool {
        func getPrefersRtlDirectionFn() -> Bool {
            return RCTI18nUtil.sharedInstance().isRTL()
        }

        return runOnMainThreadSync(getPrefersRtlDirectionFn)
    }

    func getStatusBarDimensions() -> Dimensions {
        func getStatusBarDimensionsFn() -> Dimensions {
            guard let window = getMainWindow(),
                  let statusBarManager = window.windowScene?.statusBarManager else {
                // this should never happen, but it's better to return defaults
                return Dimensions(width: 0, height: 0)
            }

            let statusBarSize = statusBarManager.statusBarFrame.size

            return Dimensions(width: statusBarSize.width, height: statusBarSize.height)
        }

        return runOnMainThreadSync(getStatusBarDimensionsFn)
    }

    func getPixelRatio() -> Double {
        func getPixelRatioFn() -> Double {
            guard let presentedViewController = RCTPresentedViewController(),
                  let window = presentedViewController.view.window else {

                // when user goes to background RCTPresentedViewController is not available, try to get last known value
                if let cachedRuntime = self.miniRuntime, UIApplication.shared.applicationState == .background {
                    return cachedRuntime.pixelRatio;
                }
                
                // when the app is launched in the background there is no foreground window yet, fall back to the screen
                return UIScreen.main.scale
            }

            return window.screen.scale
        }

        return runOnMainThreadSync(getPixelRatioFn)
    }

    func setRootViewBackgroundColor(color: Double) throws {
        DispatchQueue.main.async {
            // use the root view controller, not the presented one, so an open modal isn't painted instead
            guard let rootViewController = RCTKeyWindow()?.rootViewController else {
                print("🦄 Unistyles: Couldn't set rootView backgroundColor")

                return
            }

            rootViewController.view.backgroundColor = UIColor.fromInt(Int(color))
        }
    }

    func getNavigationBarDimensions() -> Dimensions {
        return Dimensions(width: 0, height: 0)
    }

    func setStatusBarHidden(isHidden: Bool) throws {
        self.onNativePlatformChange()
    }

    // not implemented for iOS as there are no such APIs
    func setNavigationBarHidden(isHidden: Bool) throws {}

    // implemented from JS
    func setImmersiveMode(isEnabled: Bool) throws {}
}

#endif
