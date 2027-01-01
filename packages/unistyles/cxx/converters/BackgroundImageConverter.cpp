#include "BackgroundImageConverter.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include "RNCompat.h"

#if __has_include(<react/featureflags/ReactNativePublicFeatureFlags.h>)
#include <react/featureflags/ReactNativePublicFeatureFlags.h>
#define UNISTYLES_RN_FEATURE_FLAGS facebook::react::ReactNativeFeatureFlags_DO_NOT_USE
#else
#include <react/featureflags/ReactNativeFeatureFlags.h>
#define UNISTYLES_RN_FEATURE_FLAGS facebook::react::ReactNativeFeatureFlags
#endif

// React Native 0.83 added a C++ CSS parser for background images. Without
// enableNativeCSSParsing, the native props parser only accepts the processed
// form (array of gradient objects), so strings are converted here on both
// platforms.
#if __has_include(<react/renderer/css/CSSBackgroundImage.h>)
#include <folly/Conv.h>
#include <react/renderer/css/CSSBackgroundImage.h>
#include <react/renderer/css/CSSValueParser.h>
#define UNISTYLES_HAS_RN_BACKGROUND_IMAGE_PARSER 1
#endif

namespace margelo::nitro::unistyles::converters {

#ifdef UNISTYLES_HAS_RN_BACKGROUND_IMAGE_PARSER
namespace {

using namespace facebook::react;

using CSSLengthPercentage = std::variant<CSSLength, CSSPercentage>;
using CSSGradientItems = std::vector<std::variant<CSSColorStop, CSSColorHint>>;

// same output as React Native's processBackgroundImage.js
folly::dynamic toPosition(const CSSLengthPercentage &value) {
  if (std::holds_alternative<CSSLength>(value)) {
    return std::get<CSSLength>(value).value;
  }

  return folly::to<std::string>(std::get<CSSPercentage>(value).value) + "%";
}

// ARGB, same as processColor
int32_t toColor(const CSSColor &color) {
  return static_cast<int32_t>((static_cast<uint32_t>(color.a) << 24) |
                              (static_cast<uint32_t>(color.r) << 16) |
                              (static_cast<uint32_t>(color.g) << 8) |
                              static_cast<uint32_t>(color.b));
}

folly::dynamic toColorStops(const CSSGradientItems &items) {
  folly::dynamic colorStops = folly::dynamic::array();

  for (const auto &item : items) {
    if (std::holds_alternative<CSSColorHint>(item)) {
      colorStops.push_back(folly::dynamic::object("color", nullptr)(
          "position", toPosition(std::get<CSSColorHint>(item).position)));

      continue;
    }

    const auto &colorStop = std::get<CSSColorStop>(item);
    auto color = toColor(colorStop.color);

    colorStops.push_back(folly::dynamic::object("color", color)(
        "position", colorStop.startPosition.has_value()
                        ? toPosition(*colorStop.startPosition)
                        : nullptr));

    if (colorStop.endPosition.has_value()) {
      colorStops.push_back(folly::dynamic::object("color", color)(
          "position", toPosition(*colorStop.endPosition)));
    }
  }

  return colorStops;
}

std::string toKeyword(CSSLinearGradientDirectionKeyword keyword) {
  switch (keyword) {
  case CSSLinearGradientDirectionKeyword::ToTopLeft:
    return "to top left";
  case CSSLinearGradientDirectionKeyword::ToTopRight:
    return "to top right";
  case CSSLinearGradientDirectionKeyword::ToBottomLeft:
    return "to bottom left";
  case CSSLinearGradientDirectionKeyword::ToBottomRight:
    return "to bottom right";
  }

  return "to bottom right";
}

folly::dynamic
toDirection(const std::optional<CSSLinearGradientDirection> &direction) {
  if (!direction.has_value()) {
    return folly::dynamic::object("type", "angle")("value", 180.0);
  }

  const auto &value = direction->value;

  if (std::holds_alternative<CSSAngle>(value)) {
    return folly::dynamic::object("type", "angle")(
        "value", std::get<CSSAngle>(value).degrees);
  }

  return folly::dynamic::object("type", "keyword")(
      "value", toKeyword(std::get<CSSLinearGradientDirectionKeyword>(value)));
}

folly::dynamic toLinearGradient(const CSSLinearGradientFunction &gradient) {
  return folly::dynamic::object("type", "linear-gradient")(
      "direction", toDirection(gradient.direction))(
      "colorStops", toColorStops(gradient.items));
}

std::string toSizeKeyword(CSSRadialGradientSizeKeyword keyword) {
  switch (keyword) {
  case CSSRadialGradientSizeKeyword::ClosestSide:
    return "closest-side";
  case CSSRadialGradientSizeKeyword::ClosestCorner:
    return "closest-corner";
  case CSSRadialGradientSizeKeyword::FarthestSide:
    return "farthest-side";
  case CSSRadialGradientSizeKeyword::FarthestCorner:
    return "farthest-corner";
  }

  return "farthest-corner";
}

folly::dynamic toRadialGradient(const CSSRadialGradientFunction &gradient) {
  folly::dynamic size = "farthest-corner";
  folly::dynamic position = folly::dynamic::object("top", "50%")("left", "50%");

  if (gradient.size.has_value()) {
    const auto &value = *gradient.size;

    if (std::holds_alternative<CSSRadialGradientSizeKeyword>(value)) {
      size = toSizeKeyword(std::get<CSSRadialGradientSizeKeyword>(value));
    } else {
      const auto &explicitSize = std::get<CSSRadialGradientExplicitSize>(value);

      size = folly::dynamic::object("x", toPosition(explicitSize.sizeX))(
          "y", toPosition(explicitSize.sizeY));
    }
  }

  if (gradient.position.has_value()) {
    const auto &value = *gradient.position;

    position = folly::dynamic::object();

    if (value.top.has_value()) {
      position["top"] = toPosition(*value.top);
    }

    if (value.bottom.has_value()) {
      position["bottom"] = toPosition(*value.bottom);
    }

    if (value.left.has_value()) {
      position["left"] = toPosition(*value.left);
    }

    if (value.right.has_value()) {
      position["right"] = toPosition(*value.right);
    }
  }

  auto isCircle = gradient.shape.has_value() &&
                  *gradient.shape == CSSRadialGradientShape::Circle;

  return folly::dynamic::object("type", "radial-gradient")(
      "shape", isCircle ? "circle" : "ellipse")("size", std::move(size))(
      "position", std::move(position))("colorStops",
                                       toColorStops(gradient.items));
}

const folly::dynamic &getOrNull(const folly::dynamic &object, const char *key) {
  static const folly::dynamic null = nullptr;
  const auto *value = object.get_ptr(key);

  return value != nullptr ? *value : null;
}

// React Native's processColor.js, null for an invalid color
folly::dynamic processStopColor(const folly::dynamic &color,
                                const ProcessColor &processColor) {
  if (color.isString()) {
    return processColor(color.getString());
  }

  // RGBA to ARGB
  if (color.isNumber()) {
    auto value = color.asDouble();

    if (!(value >= 0 && value <= 0xffffffff) || value != std::floor(value)) {
      return nullptr;
    }

    auto rgba = static_cast<uint32_t>(value);

    return static_cast<int32_t>((rgba << 24) | (rgba >> 8));
  }

  if (!color.isObject()) {
    return nullptr;
  }

#ifdef ANDROID
  // PlatformColor, resolved natively
  return color.count("resource_paths") > 0 ? color : nullptr;
#else
  // PlatformColor, resolved natively
  if (color.count("semantic") > 0) {
    return color;
  }

  // DynamicColorIOS
  const auto &dynamicColor = getOrNull(color, "dynamic");

  if (!dynamicColor.isObject()) {
    return nullptr;
  }

  folly::dynamic appearances = folly::dynamic::object();

  for (const auto &[appearance, value] : dynamicColor.items()) {
    appearances[appearance] = processStopColor(value, processColor);
  }

  return folly::dynamic::object("dynamic", std::move(appearances));
#endif
}

// processColorStops in React Native's processBackgroundImage.js
std::optional<folly::dynamic>
processColorStops(const folly::dynamic &colorStops,
                  const ProcessColor &processColor) {
  if (!colorStops.isArray()) {
    return std::nullopt;
  }

  folly::dynamic processedColorStops = folly::dynamic::array();

  for (const auto &colorStop : colorStops) {
    if (!colorStop.isObject()) {
      return std::nullopt;
    }

    const auto &color = getOrNull(colorStop, "color");
    const auto &positions = getOrNull(colorStop, "positions");
    auto hasPositions = positions.isArray() && !positions.empty();
    // transition hint, eg. red, 20%, blue
    auto isHint = color.isNull() && hasPositions && positions.size() == 1;
    auto processedColor =
        isHint ? folly::dynamic(nullptr) : processStopColor(color, processColor);

    if (!isHint && processedColor.isNull()) {
      return std::nullopt;
    }

    if (!hasPositions) {
      processedColorStops.push_back(
          folly::dynamic::object("color", processedColor)("position", nullptr));

      continue;
    }

    for (const auto &position : positions) {
      if (!position.isNumber() &&
          !(position.isString() && position.getString().ends_with('%'))) {
        return std::nullopt;
      }

      processedColorStops.push_back(folly::dynamic::object(
          "color", processedColor)("position", position));
    }
  }

  return processedColorStops;
}

std::optional<folly::dynamic>
processLinearGradient(const folly::dynamic &gradient,
                      folly::dynamic &&colorStops) {
  const auto &direction = getOrNull(gradient, "direction");
  std::optional<CSSLinearGradientDirection> parsedDirection;

  if (!direction.isNull()) {
    if (!direction.isString()) {
      return std::nullopt;
    }

    // the CSS parser skips outer spaces and reads a blank direction as the
    // default one, React Native rejects both
    const auto &value = direction.getString();

    if (value.empty() || std::isspace(static_cast<unsigned char>(value.front())) ||
        std::isspace(static_cast<unsigned char>(value.back()))) {
      return std::nullopt;
    }

    auto maybeDirection =
        parseCSSProperty<CSSLinearGradientDirection>(value);

    if (!std::holds_alternative<CSSLinearGradientDirection>(maybeDirection)) {
      return std::nullopt;
    }

    parsedDirection = std::get<CSSLinearGradientDirection>(maybeDirection);
  }

  return folly::dynamic::object("type", "linear-gradient")(
      "direction", toDirection(parsedDirection))("colorStops",
                                                 std::move(colorStops));
}

std::optional<folly::dynamic>
processRadialGradient(const folly::dynamic &gradient,
                      folly::dynamic &&colorStops) {
  folly::dynamic shape = "ellipse";
  folly::dynamic size = "farthest-corner";
  folly::dynamic position = folly::dynamic::object("top", "50%")("left", "50%");

  if (const auto &value = getOrNull(gradient, "shape"); !value.isNull()) {
    if (value != "circle" && value != "ellipse") {
      return std::nullopt;
    }

    shape = value;
  }

  if (const auto &value = getOrNull(gradient, "size"); !value.isNull()) {
    auto isKeyword = value == "closest-side" || value == "closest-corner" ||
                     value == "farthest-side" || value == "farthest-corner";
    auto isExplicitSize = value.isObject() && !getOrNull(value, "x").isNull() &&
                          !getOrNull(value, "y").isNull();

    if (!isKeyword && !isExplicitSize) {
      return std::nullopt;
    }

    size = value;
  }

  if (const auto &value = getOrNull(gradient, "position"); !value.isNull()) {
    position = value;
  }

  return folly::dynamic::object("type", "radial-gradient")(
      "shape", std::move(shape))("size", std::move(size))(
      "position", std::move(position))("colorStops", std::move(colorStops));
}

} // namespace
#endif

bool isBackgroundImagePropName(const std::string &propertyName) {
  return propertyName == "backgroundImage" ||
         propertyName == "experimental_backgroundImage";
}

bool hasSafeBackgroundImageColorStops(const folly::dynamic &backgroundImages) {
  if (!backgroundImages.isArray()) {
    return false;
  }

  return std::all_of(
      backgroundImages.begin(), backgroundImages.end(), [](const auto &image) {
        if (!image.isObject() || image.count("colorStops") == 0) {
          return false;
        }

        const auto &colorStops = image["colorStops"];

        return colorStops.isArray() && colorStops.size() >= 2;
      });
}

std::optional<folly::dynamic>
parseBackgroundImageString(const std::string &backgroundImageString) {
#ifdef UNISTYLES_HAS_RN_BACKGROUND_IMAGE_PARSER
  using namespace facebook::react;

  auto maybeBackgroundImages =
      parseCSSProperty<CSSBackgroundImageList>(backgroundImageString);

  if (!std::holds_alternative<CSSBackgroundImageList>(maybeBackgroundImages)) {
    return folly::dynamic::array();
  }

  folly::dynamic backgroundImages = folly::dynamic::array();

  for (const auto &backgroundImage :
       std::get<CSSBackgroundImageList>(maybeBackgroundImages)) {
    if (std::holds_alternative<CSSLinearGradientFunction>(backgroundImage)) {
      backgroundImages.push_back(
          toLinearGradient(std::get<CSSLinearGradientFunction>(backgroundImage)));
    } else if (std::holds_alternative<CSSRadialGradientFunction>(
                   backgroundImage)) {
      backgroundImages.push_back(
          toRadialGradient(std::get<CSSRadialGradientFunction>(backgroundImage)));
    }
  }

  return hasSafeBackgroundImageColorStops(backgroundImages)
             ? std::move(backgroundImages)
             : folly::dynamic::array();
#else
  return std::nullopt;
#endif
}

// Array.isArray branch of React Native's processBackgroundImage.js, one invalid
// gradient clears all of them
std::optional<folly::dynamic>
processBackgroundImageArray(const folly::dynamic &backgroundImages,
                            const ProcessColor &processColor) {
#ifdef UNISTYLES_HAS_RN_BACKGROUND_IMAGE_PARSER
  folly::dynamic processedBackgroundImages = folly::dynamic::array();

  if (!backgroundImages.isArray()) {
    return processedBackgroundImages;
  }

  for (const auto &backgroundImage : backgroundImages) {
    if (!backgroundImage.isObject()) {
      return folly::dynamic::array();
    }

    auto colorStops =
        processColorStops(getOrNull(backgroundImage, "colorStops"), processColor);

    if (!colorStops.has_value()) {
      return folly::dynamic::array();
    }

    const auto &type = getOrNull(backgroundImage, "type");
    auto isLinear = type == "linear-gradient";

    if (!isLinear && type != "radial-gradient") {
      continue;
    }

    auto gradient = isLinear ? processLinearGradient(backgroundImage,
                                                     std::move(*colorStops))
                             : processRadialGradient(backgroundImage,
                                                     std::move(*colorStops));

    if (!gradient.has_value()) {
      return folly::dynamic::array();
    }

    processedBackgroundImages.push_back(std::move(*gradient));
  }

  return hasSafeBackgroundImageColorStops(processedBackgroundImages)
             ? std::move(processedBackgroundImages)
             : folly::dynamic::array();
#else
  return std::nullopt;
#endif
}

// React Native parses background images natively since 0.83, but only with
// enableNativeCSSParsing. Otherwise its view props expect the processed array,
// so they read a string as no background image.
bool canReactNativeParseBackgroundImage() {
#if REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 83
  return UNISTYLES_RN_FEATURE_FLAGS::enableNativeCSSParsing();
#else
  return false;
#endif
}

} // namespace margelo::nitro::unistyles::converters
