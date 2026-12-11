#include "FontWeightConverter.h"

#include <cmath>

// React Native's Text and TextInput convert a number fontWeight to a string in
// JS. Android's TextInput view manager only reads the string, and throws a
// ClassCastException for a number, so shadow tree updates convert it here.
namespace margelo::nitro::unistyles::converters {

bool isFontWeightPropName(const std::string &propertyName) {
  return propertyName == "fontWeight";
}

std::optional<std::string> fontWeightToString(double fontWeight) {
  if (!std::isfinite(fontWeight) || std::trunc(fontWeight) != fontWeight ||
      fontWeight < 1 || fontWeight > 1000) {
    return std::nullopt;
  }

  return std::to_string(static_cast<int>(fontWeight));
}

} // namespace margelo::nitro::unistyles::converters
