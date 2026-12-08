# V5 PC release design lock

Decision: use the **most recent approved Claude Glass World** desktop work, not the tagged alpha.157 skin or the withdrawn Android redesign. This applies to the next V5 alpha and the eventual stable package; it does not authorize publishing.

## Pinned design reference

- Approved direction recorded in the Claude handoff at 7aae65ca6c6bbba7793217663bafe093aba5f575.
- Glass World V3 across Monitor and Workspace: 2b1a79f6. Latest approved design lineage includes the opt-in light palette at 6cc1b850; keep the existing dark default. No new theme-switch UI is required by this pin.
- Keep Claude's calmer cobalt canvas, hairline edges and single translucent toolbar. Apply it to the existing PC routes. Do not trade away the user's later functional decisions: fleet-first live screens, no preview restart on an ordinary focus click, separate Cloud Phones, per-service Accounts pages and views, approvals with immediately visible status/screen, and explicit coverage options. These still need smoke checks on the exact candidate; the guard does not prove each feature is present.
- Android keeps its approved separate look. This is a PC design lock, not a reinstatement of the reverted V5 Android mockup.

## Release enforcement

- Windows packaging checks the compiled Glass index and its referenced JS/CSS before embedding them. It checks the actual Glass runtime served by the scratch installation and compares those asset SHA-256 values with the checked build. Missing or older styling, unreferenced assets, or differing packaged bytes stop the build.
- The standalone Glass publish workflow also checks the built Glass site before zipping it. It rejects an older alpha.157-style shell rather than accepting a cosmetic version label.
- Verify visually on the *exact installer* before release: Monitor Home, Workspace Home, a multi-phone fleet → focus → back, Accounts → app page and view switch, and approvals. Check a narrow window, keyboard focus, readable text and default dark theme. If any major behavior regresses, hold the build and correct it before publishing.
- Current PC was observed serving the expected active Glass World code and styling. That is not the final installer or a physical release sign-off. The change is local and unpushed.
