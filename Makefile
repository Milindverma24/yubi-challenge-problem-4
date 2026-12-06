.PHONY: install ui test package train gen-samples audit benchmark serve run docker clean

JAR := target/vachan-auditor-0.1.0.jar
HOST ?= 127.0.0.1
PORT ?= 8000

install:
	mvn dependency:go-offline
	cd frontend && npm install

ui:
	cd frontend && npm run build
	@grep -rnE "https?://(fonts\.googleapis|cdn\.|unpkg\.com)" src/main/resources/static && exit 1 || echo "SELF_CONTAINED_OK"

test:
	mvn -o test

package:
	mvn -o package -DskipTests

$(JAR): pom.xml $(shell find src/main -type f)
	mvn -o package -DskipTests

train: $(JAR)
	java -jar $(JAR) train

gen-samples: $(JAR)
	java -jar $(JAR) gen-samples

audit: $(JAR)
	java -jar $(JAR) audit

benchmark: $(JAR)
	java -jar $(JAR) benchmark

serve: $(JAR)
	HOST=$(HOST) PORT=$(PORT) java -jar $(JAR) serve

run: ui $(JAR)
	HOST=$(HOST) PORT=$(PORT) java -jar $(JAR) all

docker:
	docker build -t vachan-auditor:latest .

clean:
	mvn clean
