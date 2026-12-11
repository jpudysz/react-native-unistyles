#pragma once

#include <optional>
#include <string>

namespace margelo::nitro::unistyles::converters {

bool isFontWeightPropName(const std::string &propertyName);
// a whole weight from 1 to 1000, as the string React Native renders
std::optional<std::string> fontWeightToString(double fontWeight);

} // namespace margelo::nitro::unistyles::converters
