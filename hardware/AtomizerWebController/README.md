# 网站联动雾化控制器

此程序沿用已实测的低电平启动、高电平关闭接法。它上电保持十路关闭，等待网页指令。

| 雾化器 | S 对应的 ESP32 引脚 | 气味 |
|---|---|---|
| 1 / 2 / 3 / 4 | GPIO4 / 5 / 6 / 7 | 春 / 夏 / 秋 / 冬 |
| 5 / 6 | GPIO8 / 9 | 室内 / 室外 |
| 7 / 8 | GPIO15 / 16 | 自然 / 人造 |
| 9 / 10 | GPIO17 / 18 | 白天 / 夜晚 |

1. 在 Arduino IDE 打开 `AtomizerWebController.ino`，用之前调试成功的开发板选项和 COM 口上传。串口速率为 `115200`。原生 USB 接口使用 `USB CDC On Boot: Enabled`，板载 USB 转串口接口使用 `Disabled`。上传后关闭 Arduino 串口监视器，释放 COM 口。[Espressif USB 指南](https://docs.espressif.com/projects/arduino-esp32/en/latest/tutorials/cdc_dfu_flash.html)
2. 用桌面 Edge 或 Chrome 打开本地网站 `http://127.0.0.1:5173/`。在 **Compose** 页点击 **Connect ESP32 via USB**，选择刚才上传用的 COM 口。浏览器会要求选择串口。[Chrome 串口指南](https://developer.chrome.com/docs/capabilities/serial/)
3. 确认四组气味后点击 **Form the memory**。网页同时发起生成并向 ESP32 下发一次四路混合指令。点 **Start over** 会立即发停止指令并返回季节页。每次最多喷 2 秒，由 ESP32 固件计时。恢复之前的 Meshy 任务时不会再次喷雾。

第一次联调可把固件顶部的 `enableOutputs` 改成 `false` 再上传，网页会显示模拟模式。实物联调时恢复为 `true`。顺序测试仅验证了单路驱动，多路供电需能承受四路同时工作。沿用已经验证的信号与供电方式，初次实物联调用水测试。
