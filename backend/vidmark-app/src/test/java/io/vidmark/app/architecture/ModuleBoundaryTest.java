package io.vidmark.app.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import java.util.Arrays;

@AnalyzeClasses(packages = "io.vidmark", importOptions = ImportOption.DoNotIncludeTests.class)
class ModuleBoundaryTest {

    private static final String[] MODULES = {
            "shared",
            "integrations",
            "privacy",
            "identity",
            "users",
            "preferences",
            "videos",
            "usage",
            "materials",
            "ai",
            "hovie",
            "translate",
            "app"
    };

    @ArchTest
    static final ArchRule shared = moduleMayOnlyDependOn("shared");

    @ArchTest
    static final ArchRule integrations = moduleMayOnlyDependOn("integrations", "shared");

    @ArchTest
    static final ArchRule privacy = moduleMayOnlyDependOn("privacy", "shared", "integrations");

    @ArchTest
    static final ArchRule identity = moduleMayOnlyDependOn("identity", "shared", "privacy", "integrations");

    @ArchTest
    static final ArchRule users = moduleMayOnlyDependOn("users", "shared", "identity");

    @ArchTest
    static final ArchRule preferences = moduleMayOnlyDependOn("preferences", "shared", "identity");

    @ArchTest
    static final ArchRule videos = moduleMayOnlyDependOn("videos", "shared", "identity", "privacy");

    @ArchTest
    static final ArchRule usage = moduleMayOnlyDependOn("usage", "shared", "identity", "privacy");

    @ArchTest
    static final ArchRule materials = moduleMayOnlyDependOn(
            "materials", "shared", "identity", "videos", "usage", "privacy");

    @ArchTest
    static final ArchRule ai = moduleMayOnlyDependOn(
            "ai", "shared", "identity", "usage", "privacy", "integrations", "videos");

    @ArchTest
    static final ArchRule hovie = moduleMayOnlyDependOn(
            "hovie", "shared", "ai", "materials", "usage", "privacy", "identity");

    @ArchTest
    static final ArchRule translate = moduleMayOnlyDependOn(
            "translate", "shared", "ai", "usage", "privacy", "videos");

    private static ArchRule moduleMayOnlyDependOn(String module, String... allowed) {
        String[] forbidden = Arrays.stream(MODULES)
                .filter(other -> !other.equals(module))
                .filter(other -> Arrays.stream(allowed).noneMatch(other::equals))
                .map(other -> "io.vidmark." + other + "..")
                .toArray(String[]::new);

        return noClasses()
                .that().resideInAPackage("io.vidmark." + module + "..")
                .should().dependOnClassesThat().resideInAnyPackage(forbidden)
                .because(module + " must follow the documented module DAG")
                .allowEmptyShould(true);
    }
}
