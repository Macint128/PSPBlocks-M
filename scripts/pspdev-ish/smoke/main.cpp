#include <pspkernel.h>
#include <pspdebug.h>
#include <pspdisplay.h>
#include <vector>
#include <string>
#include <stdexcept>
PSP_MODULE_INFO("iSH PSPDEV test", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER | THREAD_ATTR_VFPU);
int main() {
    pspDebugScreenInit();
    std::vector<int> values{1, 2, 3};
    std::string result = "C++ compiler and SDK OK";
    try { throw std::runtime_error(result); }
    catch (const std::exception &e) { pspDebugScreenPrintf("%s: %d\n", e.what(), values[2]); }
    sceKernelDelayThread(1000000);
    sceKernelExitGame();
    return 0;
}
