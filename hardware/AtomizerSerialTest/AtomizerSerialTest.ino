#include <Arduino.h>
#include <driver/gpio.h>
#include <stdio.h>
#include <string.h>

enum class OutputMode { SerialOnly, ActiveHigh, ActiveLow };

// Keep SerialOnly for the first USB test. The GPIOs stay untouched.
// Select an output mode only after verifying that the module uses a held level.
constexpr OutputMode outputMode = OutputMode::SerialOnly;
constexpr gpio_num_t pins[] = {
  GPIO_NUM_4, GPIO_NUM_5, GPIO_NUM_6, GPIO_NUM_7, GPIO_NUM_8,
  GPIO_NUM_9, GPIO_NUM_10, GPIO_NUM_11, GPIO_NUM_12, GPIO_NUM_13,
};
constexpr uint32_t testMs = 1000;
constexpr uint32_t mixMs = 3000;
constexpr uint32_t baudRate = 115200;

uint16_t mask = 0;
uint32_t startedAt = 0;
uint32_t duration = 0;
char line[48];
size_t lineLength = 0;
bool discardLine = false;

void setOutputs(uint16_t nextMask) {
  if (outputMode != OutputMode::SerialOnly) {
    const bool activeLevel = outputMode == OutputMode::ActiveHigh;
    // Clear the previous selection before applying a new one.
    for (gpio_num_t pin : pins) gpio_set_level(pin, !activeLevel);
    for (size_t index = 0; index < 10; ++index) {
      if (nextMask & (1U << index)) gpio_set_level(pins[index], activeLevel);
    }
  }
  mask = nextMask;
}

void printStatus() {
  Serial.print(outputMode == OutputMode::SerialOnly ? "SIM " : "GPIO ");
  if (!mask) {
    Serial.println("OFF");
    return;
  }
  Serial.print("ON channels:");
  for (size_t index = 0; index < 10; ++index) {
    if (mask & (1U << index)) { Serial.print(' '); Serial.print(index + 1); }
  }
  Serial.println();
}

void startOutputs(uint16_t nextMask, uint32_t runMs) {
  duration = runMs;
  startedAt = millis();
  setOutputs(nextMask);
  printStatus();
}

void handleCommand(const char *command) {
  if (strcmp(command, "stop") == 0) {
    setOutputs(0);
    printStatus();
    return;
  }
  if (strcmp(command, "status") == 0) {
    printStatus();
    return;
  }
  // Width limits keep parsing safe even for a malformed serial command.
  int season, place, element, time;
  char extra;
  if (sscanf(command, "test %2d %c", &season, &extra) == 1 && season >= 1 && season <= 10) {
    startOutputs(1U << (season - 1), testMs);
    return;
  }
  if (sscanf(command, "mix %2d %2d %2d %2d %c", &season, &place, &element, &time, &extra) == 4 &&
      season >= 1 && season <= 4 && place >= 5 && place <= 6 &&
      element >= 7 && element <= 8 && time >= 9 && time <= 10) {
    startOutputs((1U << (season - 1)) | (1U << (place - 1)) |
                 (1U << (element - 1)) | (1U << (time - 1)), mixMs);
    return;
  }
  Serial.println("Commands: test 1..10 | mix 3 6 7 10 | stop | status");
}

void setup() {
  if (outputMode != OutputMode::SerialOnly) {
    const bool inactiveLevel = outputMode == OutputMode::ActiveLow;
    for (gpio_num_t pin : pins) {
      gpio_set_level(pin, inactiveLevel);
      gpio_set_direction(pin, GPIO_MODE_OUTPUT);
    }
  }
  Serial.begin(baudRate);
  printStatus();
}

void loop() {
  if (mask && millis() - startedAt >= duration) {
    setOutputs(0);
    printStatus();
  }

  // Limit parsing work per loop so continuous serial input cannot block cutoff.
  for (size_t bytes = 0; bytes < sizeof(line) && Serial.available(); ++bytes) {
    const char received = static_cast<char>(Serial.read());
    if (received == '\r' || received == '\n') {
      if (!discardLine && lineLength) {
        line[lineLength] = '\0';
        handleCommand(line);
      }
      lineLength = 0;
      discardLine = false;
    } else if (!discardLine && lineLength < sizeof(line) - 1 && received >= ' ' && received <= '~') {
      line[lineLength++] = received;
    } else {
      discardLine = true;
    }
  }
}
