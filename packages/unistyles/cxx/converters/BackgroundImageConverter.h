#pragma once

#include <folly/dynamic.h>
#include <functional>
#include <optional>
#include <string>

namespace margelo::nitro::unistyles::converters {

// React Native's processColor, null for an invalid color
using ProcessColor = std::function<folly::dynamic(const folly::dynamic &color)>;

bool isBackgroundImagePropName(const std::string &propertyName);
bool hasSafeBackgroundImageColorStops(const folly::dynamic &backgroundImages);
std::optional<folly::dynamic>
parseBackgroundImageString(const std::string &backgroundImageString);
std::optional<folly::dynamic>
processBackgroundImageArray(const folly::dynamic &backgroundImages,
                            const ProcessColor &processColor);
bool canReactNativeParseBackgroundImage();

} // namespace margelo::nitro::unistyles::converters
