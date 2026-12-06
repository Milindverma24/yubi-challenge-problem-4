package com.vachan.auditor;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.vachan.auditor.engine.PolicyStore;
import com.vachan.auditor.engine.SemanticClassifier;
import com.vachan.auditor.engine.Tier2Trainer;
import com.vachan.auditor.simulator.BenchmarkRunner;
import com.vachan.auditor.simulator.CallGenerator;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Random;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Application entry point supporting HTTP server mode ({@code serve}, default) as well as
 * headless CLI commands ({@code train}, {@code benchmark}, {@code audit}, {@code gen-samples}, {@code all}).
 */
@SpringBootApplication
public class Application {
    public static void main(String[] args) throws Exception {
        String cmd = args.length > 0 ? args[0].trim().toLowerCase() : "serve";
        switch (cmd) {
            case "train" -> runTrain();
            case "benchmark" -> runBenchmark();
            case "audit" -> runAuditSamples();
            case "gen-samples" -> runGenSamples();
            case "all" -> {
                runTrain();
                runBenchmark();
                runAuditSamples();
                SpringApplication.run(Application.class, args);
            }
            case "serve" -> SpringApplication.run(Application.class, args);
            default -> {
                if (cmd.startsWith("--")) {
                    SpringApplication.run(Application.class, args);
                } else {
                    System.err.println("Unknown command: " + cmd + " (expected serve|train|benchmark|audit|gen-samples|all)");
                    System.exit(2);
                }
            }
        }
    }

    private static void runTrain() {
        Path artDir = Path.of(envOrDefault("VACHAN_ARTIFACT_DIR", "artifacts"));
        SemanticClassifier clf = Tier2Trainer.train();
        Path target = Tier2Trainer.defaultArtifactPath(artDir);
        try {
            clf.save(target);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
        System.out.println("Trained Tier-2 model " + clf.modelVersion()
                + " digest=" + clf.modelDigest()
                + " T=" + clf.temperature()
                + " thresholds=" + clf.thresholds()
                + " saved=" + target);
    }

    private static void runBenchmark() throws Exception {
        Path policyPath = Path.of(envOrDefault("VACHAN_POLICY_PATH", "config/policies.yaml"));
        Path artDir = Path.of(envOrDefault("VACHAN_ARTIFACT_DIR", "artifacts"));
        Path samplePath = Path.of(envOrDefault("VACHAN_SAMPLE_CALLS_PATH", "data/sample_calls.jsonl"));
        PolicyStore store = new PolicyStore(policyPath);
        SemanticClassifier sem = Tier2Trainer.loadOrTrain(artDir);

        Map<String, Object> report = BenchmarkRunner.runFull(store, sem, samplePath, 2_000, 600, 1_000, 7, null);
        Path outPath = Path.of("reports/benchmark_report.json");
        Files.createDirectories(outPath.getParent());
        ObjectMapper mapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
        String json = mapper.writeValueAsString(report);
        Files.writeString(outPath, json);
        System.out.println(json);
    }

    private static void runAuditSamples() throws Exception {
        Path policyPath = Path.of(envOrDefault("VACHAN_POLICY_PATH", "config/policies.yaml"));
        Path artDir = Path.of(envOrDefault("VACHAN_ARTIFACT_DIR", "artifacts"));
        Path samplePath = Path.of(envOrDefault("VACHAN_SAMPLE_CALLS_PATH", "data/sample_calls.jsonl"));
        PolicyStore store = new PolicyStore(policyPath);
        SemanticClassifier sem = Tier2Trainer.loadOrTrain(artDir);
        Map<String, Object> summary = BenchmarkRunner.evaluateSampleData(samplePath, store, sem);
        if (summary == null) {
            System.out.println("{\"calls\":0,\"note\":\"sample_calls.jsonl not found\"}");
            return;
        }
        ObjectMapper mapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);
        System.out.println(mapper.writeValueAsString(summary));
    }

    private static void runGenSamples() throws Exception {
        Path outPath = Path.of(envOrDefault("VACHAN_SAMPLE_CALLS_PATH", "data/sample_calls.jsonl"));
        Files.createDirectories(outPath.getParent());
        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
        Random rng = new Random(42L);
        var batch = CallGenerator.generateBatch(rng, 200, 0.30, "all", 0.30, "gen");
        StringBuilder sb = new StringBuilder();
        for (var gc : batch) {
            Map<String, Object> line = Map.of(
                    "transcript", gc.transcript(),
                    "expected_categories", gc.expectedCategories(),
                    "acceptable_extra", gc.allowedExtraCategories()
            );
            sb.append(mapper.writeValueAsString(line)).append('\n');
        }
        Files.writeString(outPath, sb.toString());
        System.out.println("Generated " + batch.size() + " synthetic calls at " + outPath);
    }

    private static String envOrDefault(String key, String fallback) {
        String val = System.getenv(key);
        return (val == null || val.isBlank()) ? fallback : val;
    }
}
