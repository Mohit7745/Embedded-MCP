/**
 * ESP32 MCP & Scratch Firmware
 * 
 * This firmware allows an external host (MCP Server or Web App) to control the ESP32's hardware
 * over Serial (115200 baud) using a simple, robust text protocol.
 * 
 * Commands:
 *   MODE <pin> <mode>      -> Set pin mode (0=INPUT, 1=OUTPUT, 2=INPUT_PULLUP)
 *   DWRITE <pin> <val>     -> Digital write (0=LOW, 1=HIGH)
 *   DREAD <pin>            -> Digital read
 *   AWRITE <pin> <val>     -> Analog write / PWM (0-255)
 *   AREAD <pin>            -> Analog read / ADC (0-4095)
 *   I2CSCAN                -> Scan I2C bus, returns list of decimal addresses
 *   I2CWRITE <addr> <reg> <v1> <v2>... -> Write bytes to I2C device
 *   I2CREAD <addr> <reg> <len>         -> Read bytes from I2C device
 *   PING                   -> Returns PONG
 */

#include <Wire.h>

#define SERIAL_BAUD 115200
#define MAX_COMMAND_LEN 128

char inputBuffer[MAX_COMMAND_LEN];
int bufferIndex = 0;

void setup() {
  Serial.begin(SERIAL_BAUD);
  // Default I2C pins for ESP32 (SDA=21, SCL=22)
  Wire.begin();
  // Turn on onboard LED if available (often pin 2 on ESP32 development boards)
  pinMode(2, OUTPUT);
  digitalWrite(2, LOW);
}

void loop() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (bufferIndex > 0) {
        inputBuffer[bufferIndex] = '\0';
        processCommand(inputBuffer);
        bufferIndex = 0;
      }
    } else {
      if (bufferIndex < MAX_COMMAND_LEN - 1) {
        inputBuffer[bufferIndex++] = c;
      }
    }
  }
}

void processCommand(char* cmdLine) {
  // Simple tokenization by spaces
  char* tokens[16];
  int tokenCount = 0;
  
  char* token = strtok(cmdLine, " ");
  while (token != NULL && tokenCount < 16) {
    tokens[tokenCount++] = token;
    token = strtok(NULL, " ");
  }
  
  if (tokenCount == 0) return;
  
  String cmd = String(tokens[0]);
  cmd.toUpperCase();
  
  if (cmd == "PING") {
    Serial.println("PONG");
    return;
  }
  
  if (cmd == "MODE" && tokenCount >= 3) {
    int pin = atoi(tokens[1]);
    int modeVal = atoi(tokens[2]);
    
    if (modeVal == 0) {
      pinMode(pin, INPUT);
    } else if (modeVal == 1) {
      pinMode(pin, OUTPUT);
    } else if (modeVal == 2) {
      pinMode(pin, INPUT_PULLUP);
    }
    Serial.printf("OK MODE %d %d\n", pin, modeVal);
    return;
  }
  
  if (cmd == "DWRITE" && tokenCount >= 3) {
    int pin = atoi(tokens[1]);
    int val = atoi(tokens[2]);
    digitalWrite(pin, val ? HIGH : LOW);
    Serial.printf("OK DWRITE %d %d\n", pin, val);
    return;
  }
  
  if (cmd == "DREAD" && tokenCount >= 2) {
    int pin = atoi(tokens[1]);
    int val = digitalRead(pin);
    Serial.printf("VALUE DREAD %d %d\n", pin, val);
    return;
  }
  
  if (cmd == "AWRITE" && tokenCount >= 3) {
    int pin = atoi(tokens[1]);
    int val = atoi(tokens[2]);
    
    // ESP32 Arduino Core supports analogWrite out of the box in newer versions.
    // If you are using an extremely old core, you can implement ledcWrite manually.
    analogWrite(pin, val);
    Serial.printf("OK AWRITE %d %d\n", pin, val);
    return;
  }
  
  if (cmd == "AREAD" && tokenCount >= 2) {
    int pin = atoi(tokens[1]);
    int val = analogRead(pin);
    Serial.printf("VALUE AREAD %d %d\n", pin, val);
    return;
  }
  
  if (cmd == "I2CSCAN") {
    Serial.print("VALUE I2CSCAN ");
    int nDevices = 0;
    for (byte address = 1; address < 127; address++) {
      Wire.beginTransmission(address);
      byte error = Wire.endTransmission();
      
      if (error == 0) {
        if (nDevices > 0) Serial.print(",");
        Serial.print(address, DEC);
        nDevices++;
      }
    }
    if (nDevices == 0) {
      Serial.print("NONE");
    }
    Serial.println();
    return;
  }
  
  if (cmd == "I2CWRITE" && tokenCount >= 3) {
    int addr = atoi(tokens[1]);
    int reg = atoi(tokens[2]);
    
    Wire.beginTransmission(addr);
    Wire.write(reg);
    for (int i = 3; i < tokenCount; i++) {
      Wire.write(atoi(tokens[i]));
    }
    byte error = Wire.endTransmission();
    
    if (error == 0) {
      Serial.println("OK I2CWRITE");
    } else {
      Serial.printf("ERROR I2CWRITE %d\n", error);
    }
    return;
  }
  
  if (cmd == "I2CREAD" && tokenCount >= 4) {
    int addr = atoi(tokens[1]);
    int reg = atoi(tokens[2]);
    int len = atoi(tokens[3]);
    
    Wire.beginTransmission(addr);
    Wire.write(reg);
    Wire.endTransmission(false); // Restart
    
    int readBytes = Wire.requestFrom(addr, len);
    Serial.print("VALUE I2CREAD ");
    for (int i = 0; i < readBytes; i++) {
      if (i > 0) Serial.print(",");
      if (Wire.available()) {
        Serial.print(Wire.read(), DEC);
      } else {
        Serial.print("0");
      }
    }
    Serial.println();
    return;
  }
  
  Serial.printf("ERROR Unknown command: %s\n", cmd.c_str());
}
