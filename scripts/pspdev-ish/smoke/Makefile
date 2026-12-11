TARGET = ish-pspdev-test
OBJS = main.o
CFLAGS = -O2 -G0 -Wall
CXXFLAGS = $(CFLAGS) -std=c++17
ASFLAGS = $(CFLAGS)
LIBS = -lstdc++
EXTRA_TARGETS = EBOOT.PBP
PSP_EBOOT_TITLE = iSH PSPDEV rebuild test
PSPSDK := $(shell psp-config --pspsdk-path)
include $(PSPSDK)/lib/build.mak
