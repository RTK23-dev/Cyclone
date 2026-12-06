// Keeps this APK installable on non-arm64 devices. No native classifier on these ABIs.
extern "C" int cyclone_needle_supported_abi() { return 0; }
