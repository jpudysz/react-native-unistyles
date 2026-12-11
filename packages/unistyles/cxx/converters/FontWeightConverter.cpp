#include "FontWeightConverter.h"

namespace margelo::nitro::unistyles::converters {

bool isFontWeightPropName(const std::string &propertyName) {
  return propertyName == "fontWeight";
}

} // namespace margelo::nitro::unistyles::converters
