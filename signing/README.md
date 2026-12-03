# Debug signing key

`pianomg-debug.keystore` signs the debug APKs that CI builds for both PianOMG apps (the practice app and PianOMG Drills).

Android only installs a new version of an app over an old one if both are signed with the same key. Without a fixed key, every CI run would sign with a new throwaway key, so each update would mean uninstalling first and losing the learner's progress.

This key is deliberately public (password `android`, alias `androiddebugkey`, as with Android's own debug keys). It is for debug builds only. Releases to the Play Store or F-Droid need a separate, private key kept outside the repository.
