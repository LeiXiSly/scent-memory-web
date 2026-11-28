# ESP32-S3 雾化器串口测试

首次测试只用一根 USB 数据线连接电脑和 ESP32。先断开雾化板的电源和 S 线。程序默认显示模拟结果，GPIO 不输出控制信号。

1. 在 Arduino IDE 打开 `AtomizerSerialTest.ino`，选择 Espressif 的 `ESP32S3 Dev Module` 和板子的 COM 口。此板标有 N16R8，可根据板卡设置选择 16 MB Flash、OPI PSRAM。若用的是 ESP32 原生 USB 口，启用 `USB CDC On Boot`。若用的是板载 USB 转串口的接口，关闭该选项，串口输出会走 UART0。[Espressif USB CDC 指南](https://docs.espressif.com/projects/arduino-esp32/en/latest/tutorials/cdc_dfu_flash.html)
2. 上传后打开串口监视器，波特率设为 `115200`，行尾选「换行」或「Both NL & CR」。发送 `status` 应显示 `SIM OFF`。
3. 发送下面的命令。`SIM ON` 表示已选中的通道，`SIM OFF` 表示全部停止。

| 命令 | 预期结果 |
|---|---|
| `test 1` | 通道 1 启动，1 秒后停止。数字可改为 1–10。 |
| `mix 3 6 7 10` | 秋、室外、自然、夜晚四路一起启动，3 秒后停止。 |
| `stop` | 立即关闭全部通道。 |
| `status` | 显示当前通道状态。 |

| 通道 | GPIO | 气味分组 |
|---|---|---|
| 1–4 | 4、5、6、7 | 春、夏、秋、冬 |
| 5–6 | 8、9 | 室内、室外 |
| 7–8 | 10、11 | 自然、人造 |
| 9–10 | 12、13 | 白天、夜晚 |

用万用表验证信号时，保持雾化板 S 线断开，将程序顶部的 `OutputMode::SerialOnly` 改成 `OutputMode::ActiveHigh`，重新上传。使用 ESP32 的 GND 作表笔参考，发送 `mix 3 6 7 10`，对应的 GPIO 应在 3 秒内约为 3.3V，随后回到低电平。改回 `SerialOnly` 可恢复纯串口测试。

只有确认该驱动的 S 支持 3.3V 信号且由持续电平控制后，才能用对应的 `ActiveHigh` 或 `ActiveLow` 档控制实物。脉冲切换型驱动需要另外设计可靠的停止方式。这款板标称 V 为 3.3–5V，工作电流仍需查规格或量单板。多路雾化板使用独立的稳压电源，按四路同时工作和其余六路待机的电流留余量，不从 ESP32 的 3V3 或 GPIO 取电。在确认电平兼容的直连方案中，独立电源负极、雾化板 G 和 ESP32 GND 需共地。实物先只接一块，用水测试并保持棉芯湿润。
