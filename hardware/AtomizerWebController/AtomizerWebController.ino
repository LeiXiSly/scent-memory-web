#include <Arduino.h>
#include <driver/gpio.h>
#include <stdio.h>
#include <string.h>

// Set false to verify USB communication with no output on the GPIOs.
constexpr bool enableOutputs = true;
constexpr gpio_num_t pins[] = {
  GPIO_NUM_4, GPIO_NUM_5, GPIO_NUM_6, GPIO_NUM_7, GPIO_NUM_8,
  GPIO_NUM_9, GPIO_NUM_15, GPIO_NUM_16, GPIO_NUM_17, GPIO_NUM_18,
};
constexpr uint32_t mixDurationMs = 2000;

bool mixing = false;
uint32_t startedAt = 0;
char line[64];
size_t length = 0;
bool discardLine = false;

void stopMix() {
  if (enableOutputs) {
    for (gpio_num_t pin : pins) gpio_set_level(pin, 1);
  }
  mixing = false;
}

void reply(unsigned int id, const char *message) {
  Serial.printf("SCENT1 %u %s\n", id, message);
}

void handleCommand(const char *packet) {
  unsigned int id;
  int contentOffset = 0;
  if (sscanf(packet, "SCENT1 %9u %n", &id, &contentOffset) != 1 || !id || !contentOffset) return;
  const char *command = packet + contentOffset;
  if (strcmp(command, "HELLO") == 0) {
    stopMix();
    reply(id, enableOutputs ? "READY GPIO" : "READY SIM");
    return;
  }
  if (strcmp(command, "STOP") == 0) {
    stopMix();
    reply(id, "OFF");
    return;
  }

  int season, place, element, time;
  char extra;
  if (sscanf(command, "MIX %2d %2d %2d %2d %c", &season, &place, &element, &time, &extra) != 4 ||
      season < 1 || season > 4 || place < 5 || place > 6 ||
      element < 7 || element > 8 || time < 9 || time > 10) {
    reply(id, "ERROR");
    return;
  }
  stopMix();
  startedAt = millis();
  mixing = true;
  if (enableOutputs) {
    const int channels[] = {season, place, element, time};
    for (int channel : channels) gpio_set_level(pins[channel - 1], 0);
  }
  reply(id, "ON");
}

void setup() {
  if (enableOutputs) {
    for (gpio_num_t pin : pins) {
      // Preload HIGH before enabling the output driver.
      gpio_set_level(pin, 1);
      gpio_set_direction(pin, GPIO_MODE_OUTPUT);
    }
  }
  Serial.begin(115200);
}

void loop() {
  if (mixing && millis() - startedAt >= mixDurationMs) {
    stopMix();
    reply(0, "OFF");
  }
  for (size_t count = 0; count < sizeof(line) && Serial.available(); ++count) {
    const char input = static_cast<char>(Serial.read());
    if (input == '\n' || input == '\r') {
      if (!discardLine && length) {
        line[length] = '\0';
        handleCommand(line);
      }
      length = 0;
      discardLine = false;
    } else if (!discardLine && length < sizeof(line) - 1 && input >= ' ' && input <= '~') {
      line[length++] = input;
    } else {
      discardLine = true;
    }
  }
}
