#!/bin/sh
# Exit 0 when the local toolchain can build the project: Maven 3.6.3+ running on
# JDK 21+, and a `java` launcher that is also 21+. `make run` uses this to choose
# between the local build and the Docker fallback, so an old JDK (say 17) on the
# path falls back to Docker instead of failing the compile.
MVN=${MVN:-mvn}
JAVA=${JAVA:-java}

command -v "$MVN" >/dev/null 2>&1 || exit 1
command -v "$JAVA" >/dev/null 2>&1 || exit 1

java_major=$("$JAVA" -XshowSettings:properties -version 2>&1 |
  awk -F'= ' '/java.specification.version/ { split($2, v, "."); print v[1] + 0; exit }')
mvn_info=$("$MVN" -v 2>/dev/null)
mvn_java=$(printf '%s\n' "$mvn_info" |
  awk '/^Java version:/ { split($3, v, "."); print v[1] + 0; exit }')
mvn_ok=$(printf '%s\n' "$mvn_info" |
  awk '/^Apache Maven/ { split($3, v, "."); print (v[1] * 10000 + v[2] * 100 + v[3] >= 30603) ? 1 : 0; exit }')

[ "${java_major:-0}" -ge 21 ] && [ "${mvn_java:-0}" -ge 21 ] && [ "${mvn_ok:-0}" = 1 ]
