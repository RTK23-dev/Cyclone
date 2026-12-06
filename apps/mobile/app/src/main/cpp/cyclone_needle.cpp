#include "cactus/cactus.h"
#include <jni.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include <array>
#include <cstring>
#include <string>

namespace {
constexpr size_t kModelBytes = 35335380;
constexpr int kMaxOutputBytes = 8192;
constexpr int kMaxTokens = 112;
const void* activeModel = nullptr;
std::string activeSchema;
bool configured = false;

std::string utf8(JNIEnv* env, jbyteArray input) {
    if (!input) return {};
    auto size = env->GetArrayLength(input);
    if (size <= 0 || size > 20000) return {};
    std::string bytes(static_cast<size_t>(size), '\0');
    env->GetByteArrayRegion(input, 0, size, reinterpret_cast<jbyte*>(bytes.data()));
    if (env->ExceptionCheck() || bytes.find('\0') != std::string::npos) return {};
    return bytes;
}

bool loadModel(const std::string& path) {
    if (activeModel) return (cactus_models() & CACTUS_TEXT) != 0;
    const int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
    if (fd < 0) return false;
    struct stat statBuffer{};
    if (fstat(fd, &statBuffer) || !S_ISREG(statBuffer.st_mode) || statBuffer.st_size != kModelBytes) {
        close(fd);
        return false;
    }
    const void* mapped = mmap(nullptr, kModelBytes, PROT_READ, MAP_PRIVATE, fd, 0);
    close(fd);
    if (mapped == MAP_FAILED) return false;
    cactus_set_threads(2);
    if (cactus_load(static_cast<const unsigned char*>(mapped), kModelBytes) < 0) {
        munmap(const_cast<void*>(mapped), kModelBytes);
        return false;
    }
    // Keep the mapping alive for as long as Cactus may hold pointers into it.
    activeModel = mapped;
    return (cactus_models() & CACTUS_TEXT) != 0;
}
}  // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_com_cyclone_mobile_mind_local_NeedleNative_warm(JNIEnv* env, jobject, jbyteArray path) {
    const auto model = utf8(env, path);
    return !model.empty() && loadModel(model) ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_com_cyclone_mobile_mind_local_NeedleNative_decide(
    JNIEnv* env, jobject, jbyteArray path, jbyteArray request, jbyteArray schema) {
    const auto weights = utf8(env, path);
    const auto text = utf8(env, request);
    const auto tools = utf8(env, schema);
    if (weights.empty() || text.empty() || tools.empty() || !loadModel(weights)) return nullptr;
    if (!configured || tools != activeSchema) {
        configured = false;
        cactus_reset();
        if (cactus_init(nullptr, tools.c_str(), nullptr) < 0) return nullptr;
        activeSchema = tools;
        configured = true;
    }
    cactus_reset();
    std::array<char, kMaxOutputBytes> output{};
    const int result = cactus_complete(text.c_str(), nullptr, 0, kMaxTokens, output.data(), output.size());
    // Drop conversation state even on failure. Only proposal text can leave this bridge.
    cactus_reset();
    if (result < 0) return nullptr;
    const auto size = strnlen(output.data(), output.size());
    if (size == 0 || size >= output.size() || output[0] != '{') return nullptr;
    auto bytes = env->NewByteArray(static_cast<jsize>(size));
    if (bytes) env->SetByteArrayRegion(bytes, 0, static_cast<jsize>(size), reinterpret_cast<const jbyte*>(output.data()));
    return bytes;
}
