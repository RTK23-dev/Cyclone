package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CycloneProfile429ContractTest {
    private fun source(path: String) = sequenceOf(
        File("src/main/java/com/cyclone/mobile/$path"),
        File("apps/mobile/app/src/main/java/com/cyclone/mobile/$path"),
    ).first { it.isFile }.readText()

    @Test fun profilesHomeLeadsWithVerifiedIdentityAndKeepsWorkingNowWithoutTabs() {
        val page = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(page.contains("private enum class ProfilesScreen { HOME, DETAIL, DETAILS, SHARED_APPS, SHARED_APP, DELETED, ESSENTIALS }"))
        assertTrue(page.contains("mutableStateOf(ProfilesScreen.HOME)"))
        assertTrue(page.contains("val currentProfile = allProfiles.firstOrNull { it.current }"))
        assertTrue(page.contains("val otherProfiles = allProfiles.filter { it.key != currentProfile?.key }"))
        assertTrue(page.contains("otherProfiles.chunked(profileColumns)"))
        val home = page.substringAfter("ProfilesScreen.HOME -> LazyColumn(").substringBefore("if (setup) ProfileSetupPage")
        assertFalse(home.contains("CyclonePageHeader("))
        assertTrue(home.contains("if (pendingRequests.isNotEmpty()) item("))
        val activeHeading = page.indexOf("ProfileSectionLabel(\"Active profile\", topInset = 0.dp)")
        val otherHeading = page.indexOf("ProfileSectionLabel(\"Other profiles\")")
        val workingHeading = page.indexOf("ProfileSectionLabel(\"Working now\")")
        assertTrue(activeHeading >= 0 && otherHeading > activeHeading && workingHeading > otherHeading)
        assertTrue(page.contains("if (showDiagnostics) {"))
        assertFalse(page.contains("CycloneSegmentedControl("))
        assertTrue(page.contains("if (trash.isNotEmpty() || backups.isNotEmpty())"))
    }

    @Test fun profilesAggregateWorkspacesByAndroidIdentityNotByApp() {
        val source = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(source.contains("val workspacesByUser = workspaces.groupBy { it.androidUserId }"))
        assertTrue(source.contains("recordByUser[userId]"))
        assertTrue(source.contains("packages = (record?.packages.orEmpty() + spaces.map { it.appPackage }).toSet()"))
    }

    @Test fun activeProfilesShowRealAppTaskStateAndWholeProfileAction() {
        val source = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(source.contains("CycloneAppIcon(packageName"))
        assertTrue(source.contains("\"\$app · \${profile.label}\""))
        assertTrue(source.contains("UiTask(exactTask).open(context)"))
        assertTrue(source.contains("\"Switch to \${profile.label}\""))
        assertTrue(source.contains("val openingMain = profile.owner"))
        assertTrue(source.contains("ProfileSetupRuntime.openProfile(context, if (openingMain) null else recordId)"))
        assertTrue(source.contains("ProfilePresentationPolicy.isCurrent(userId, verifiedCurrentUser)"))
        assertTrue(source.contains("ProfilePresentationPolicy.canStartTask("))
        assertTrue(source.contains("CyclonePendingRequests()"))
        assertFalse(source.contains("it.id in emptySet<String>()"))
    }

    @Test fun allProfilesAreFacesWithTheCurrentOneRingedAndAppCounts() {
        val source = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(source.contains("private fun ProfileIdentityCard429"))
        assertTrue(source.contains("ring = profile.current"))
        assertTrue(source.contains("ProfileWords.apps(packages.size)"))
        assertTrue(source.contains("apps.chunked(4)"))
    }

    @Test fun rootedAndNativePillsFollowStoredCloakProfileBindings() {
        val page = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(page.contains("CycloneCloakProfileBinding.readBindings(saved)"))
        // Plan 57 P3: the pill follows Cloak's health (Rooted, Rooted · check, Rooted · not working, Native).
        assertTrue(page.contains("ProfileSourcePill429(profile.cloakHealth)"))
        assertTrue(page.contains("health.pill"))
        assertTrue(page.contains("cloakBindings = cloakBindings.filter { it.profileId == record?.id }"))
        assertTrue(page.contains("onIdentifiers = { screen = ProfilesScreen.DETAILS }"))
        // A plain profile needs no label: the Cloak line shows only when Cloak is in play.
        assertTrue(page.contains("if (profile.cloakHealth != com.cyclone.mobile.connector.CloakHealth.NATIVE) ProfileSourcePill429(profile.cloakHealth)"))
    }

    @Test fun profileInfoPageShowsManagedIdsAndCopiesValuesWithoutInventingDeviceIds() {
        val page = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(page.contains("ProfileIdentityDetails429("))
        assertTrue(page.contains("ProfileIdentifierRow429("))
        assertTrue(page.contains("Cyclone profile ID"))
        assertTrue(page.contains("Android user ID"))
        assertTrue(page.contains("Parent Android user ID"))
        assertTrue(page.contains("Cloak profile ID"))
        assertTrue(page.contains("Device serial number"))
        assertTrue(page.contains("clipboard.setPrimaryClip"))
        assertTrue(page.contains("Cloak's generated device values and live root/module status aren't shared with Cyclone."))
    }

    @Test fun profileClustersMarkOnlyRecordsWithCloakBindingReferencesAsRooted() {
        val rooted = com.cyclone.mobile.runtime.workspaces.CycloneProfileRecord(
            "Cyclone_aaaaaaaaaaaaaaaa", "Rooted work", 10, 0, true, setOf("com.example.social"), "READY", true,
        )
        val native = com.cyclone.mobile.runtime.workspaces.CycloneProfileRecord(
            "Cyclone_bbbbbbbbbbbbbbbb", "Native work", 11, 0, true, setOf("com.example.video"), "READY", true,
        )
        val clusters = buildProfileClusters(
            allWorkspaces = emptyList(),
            allRecords = listOf(rooted, native),
            waiting = emptySet(),
            activeWorkspaceId = null,
            processUser = 0,
            ownerUser = 0,
            verifiedCurrentUser = 0,
            foregroundExecuting = false,
            cloakBindings = listOf(
                com.cyclone.mobile.connector.CycloneCloakBindingReference(
                    rooted.id, 10, "com.example.social", "pixel-identity-7",
                ),
            ),
        )

        assertTrue(clusters.single { it.recordId == rooted.id }.rootedByCloak)
        assertFalse(clusters.single { it.recordId == native.id }.rootedByCloak)
        assertEquals(0, clusters.single { it.recordId == native.id }.cloakBindings.size)
    }

    @Test fun groupsAreAppCentricAndReportProfileCounts() {
        val source = source("ui/v32/CycloneProfilesPage.kt")
        assertTrue(source.contains("private data class AppProfileGroup"))
        assertTrue(source.contains("profile.packages.map { it to profile }"))
        assertTrue(source.contains("AppGroupDetail429"))
        assertTrue(source.contains("if (group.profiles.size == 1) \"1 profile\" else \"\${group.profiles.size} profiles\""))
    }

    @Test fun profileCreationNamesIdentityBeforeSelectingApps() {
        val source = source("ui/ProfileSetup429.kt")
        assertTrue(source.contains("StepHeader(\"Name your profile\""))
        assertTrue(source.contains("placeholder = \"Profile name\""))
        assertFalse(source.contains("listOf(\"Creator\", \"Store\", \"Personal\")"))
        assertTrue(source.contains("ProfileSetupAction(\"Choose apps\""))
        assertTrue(source.contains("JOURNAL_DISPLAY_LABEL"))
    }

    @Test fun profileManagementUsesIconsAndCompactOpenActionsNotLegacyGreenBars() {
        val source = source("ui/ProfileSetup429.kt")
        assertTrue(source.contains("ProfileAppIcon429"))
        assertTrue(source.contains("getApplicationIcon(packageName)"))
        assertTrue(source.contains("AppIconGrid(context, packages, max = 24, onOpen ="))
        assertFalse(source.contains("Open Chrome"))
        assertFalse(source.contains("Open AnyDesk"))
        assertFalse(source.contains("Two spaces. One phone."))
    }

    @Test fun setupActionsArePinnedOutsideTheAppListAndRespectKeyboardInsets() {
        val source = source("ui/ProfileSetup429.kt")
        assertTrue(source.contains("onContinue: () -> Unit"))
        assertTrue(source.contains("ProfileSetupAction(\"Confirm apps\""))
        assertTrue(source.contains("ProfileSetupAction(\"Create profile\""))
        assertTrue(source.contains("Modifier.weight(1f).fillMaxWidth()"))
        assertTrue(source.contains("systemBarsPadding().imePadding()"))
        assertFalse(source.contains("Continue with \${selected.size}"))
        assertTrue(source.contains("goBack()"))
        assertTrue(source.contains("clickable(enabled = !app.automatic)"))
        assertTrue(source.contains("Box(Modifier.weight(1f).fillMaxWidth())"))
    }

    @Test fun friendlyNameIsPersistedSeparatelyFromOpaqueRootProfileId() {
        val source = source("runtime/workspaces/ProfileRegistryStore.kt")
        assertTrue(source.contains("const val JOURNAL_DISPLAY_LABEL = \"display_label\""))
        assertTrue(source.contains("requestedLabel ?: previous?.label ?: fallbackLabel"))
        assertTrue(source.contains("fun rename(context: Context, id: String, label: String)"))
    }

    @Test fun overlayModelControlUsesStableInLayoutCatalogSelector() {
        val controls = source("ui/v32/CycloneIntelligenceControls.kt")
        val overlay = source("ui/overlay/OverlayChrome.kt")
        assertTrue(controls.contains("fun CycloneModelPill"))
        assertTrue(controls.contains("showModelSelector: Boolean = true"))
        assertTrue(controls.contains("OpenRouterCatalogStore.picker(context)"))
        assertTrue(controls.contains("ModelPickerRows(pickerModels, currentModel)"))
        assertTrue(controls.contains("models.forEachIndexed"))
        assertFalse(controls.contains("DropdownMenu("))
        assertFalse(controls.contains("OpenRouterModelPresets.all.forEach"))
        assertTrue(overlay.contains("OverlayToolsSheetState"))
        assertTrue(source("ui/overlay/OverlayToolsSheet.kt").contains("CycloneModelIntelligencePanel("))
    }

    @Test fun inAppComposerUsesPlusMenuAndSharedModelIntelligenceSheet() {
        val source = source("ui/v32/CycloneV39AiChatPage.kt")
        // R3: the + menu's "Model & intelligence" opens the header's model sheet, the one model control on the page.
        assertTrue(source.contains("\"Model & intelligence\" -> modelMenuOpen = true"))
        assertTrue(source.contains("AskModelSheet("))
        assertTrue(File("src/main/java/com/cyclone/mobile/ui/v32/ask/AskSheets.kt").let { if (it.isFile) it else File("apps/mobile/app/src/main/java/com/cyclone/mobile/ui/v32/ask/AskSheets.kt") }.readText().contains("contentDescription = \"Model and thinking\""))
        assertTrue(source.contains("onChanged = ::persistAiControls"))
        assertFalse(source.contains("showModelPill = false"))
    }
}
