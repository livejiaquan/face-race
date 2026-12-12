// 表情賽車：起跑器（老師手上的 micro:bit）
// 按 A：每個頻道（1～9）都送一次「start」，所有學生的網頁一起倒數。
radio.setTransmitPower(7)
basic.showString("GO")
input.onButtonPressed(Button.A, function () {
    for (let 頻道 = 1; 頻道 <= 9; 頻道++) {
        radio.setGroup(頻道)
        radio.sendString("start")
        radio.sendString("start")
    }
    basic.showArrow(ArrowNames.North)
    basic.pause(1000)
    basic.showString("GO")
})
