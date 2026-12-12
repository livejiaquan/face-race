// 表情賽車：轉接板（插在學生自己電腦上的 micro:bit）
// 網頁送來的字用無線電轉給車子；收到老師起跑器的「start」就告訴網頁。
// A／B 鍵調頻道，要調到跟自己的車號一樣。
let 頻道 = 1
radio.setGroup(頻道)
radio.setTransmitPower(7)
serial.setBaudRate(BaudRate.BaudRate115200)
basic.showNumber(頻道)
serial.onDataReceived(serial.delimiters(Delimiters.NewLine), function () {
    let 指令 = serial.readUntil(serial.delimiters(Delimiters.NewLine)).trim()
    if (指令.length > 0) {
        radio.sendString(指令)
        led.toggle(4, 0)
    }
})
radio.onReceivedString(function (receivedString) {
    if (receivedString == "start") {
        serial.writeLine("start")
        basic.showArrow(ArrowNames.North)
        basic.pause(500)
        basic.showNumber(頻道)
    }
})
input.onButtonPressed(Button.A, function () {
    if (頻道 > 1) {
        頻道 += -1
    }
    radio.setGroup(頻道)
    basic.showNumber(頻道)
})
input.onButtonPressed(Button.B, function () {
    if (頻道 < 9) {
        頻道 += 1
    }
    radio.setGroup(頻道)
    basic.showNumber(頻道)
})
