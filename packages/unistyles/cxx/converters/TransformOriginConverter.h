#pragma once

#include <folly/dynamic.h>
#include <string>

namespace margelo::nitro::unistyles::converters {

bool isTransformOriginPropName(const std::string &propertyName);
folly::dynamic
parseTransformOriginString(const std::string &transformOriginString);

} // namespace margelo::nitro::unistyles::converters
