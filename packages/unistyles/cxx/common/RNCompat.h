#pragma once

// React Native 0.89 tiers its C++ headers. When an app builds with RN_STRICT_API,
// including a public header directly or any private header is an error, and public
// headers must be reached through their module umbrella <React/<Module>.h>.
// Older versions don't ship most umbrellas, so every React Native include that has
// an umbrella checks for it with __has_include and falls back to the direct header.

// REACT_NATIVE_VERSION_MAJOR / MINOR / PATCH
// cxxreact/ReactNativeVersion.h is private (and deprecated) since 0.89
#if __has_include(<React/Utils.h>)
#include <React/Utils.h>
#else
#include <cxxreact/ReactNativeVersion.h>
#endif

// version checks would silently evaluate to 0 without it
#ifndef REACT_NATIVE_VERSION_MINOR
#error "Unistyles: React Native version macros are not defined"
#endif
