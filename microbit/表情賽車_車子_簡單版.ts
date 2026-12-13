// 表情賽車：車子（簡單版，給 micro:bit V1／V1.5，完成版放不下時用）
// 跟完成版一樣收無線電和 USB 的指令；拿掉車底彩燈和內建音樂，只留車頭大燈和短嗶聲。
let 車號 = 1
let 音量 = 80  // 0～255；太吵改小、教室聽不到改大
music.setVolume(音量)
radio.setGroup(車號)
basic.showNumber(車號)
function 收到 (指令: string) {
    if (指令 == "go") {
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_Run, 255)
        basic.pause(300)
        Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    } else if (指令 == "ready") {
        Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
        basic.showIcon(IconNames.Yes)
        Tinybit.RGB_Car_Big2(0, 255, 0)
        music.playTone(988, 100)
    } else if (指令 == "count") {
        for (let 次 = 0; 次 <= 2; 次++) {
            basic.showNumber(3 - 次)
            Tinybit.RGB_Car_Big2(255, 0, 0)
            music.playTone(659, 150)
            basic.pause(100)
        }
        basic.showArrow(ArrowNames.North)
        Tinybit.RGB_Car_Big2(0, 255, 0)
        music.playTone(988, 100)
    } else if (指令 == "end") {
        終點跳舞()
    }
}
radio.onReceivedString(function (receivedString) {
    收到(receivedString)
})
serial.onDataReceived(serial.delimiters(Delimiters.NewLine), function () {
    收到(serial.readUntil(serial.delimiters(Delimiters.NewLine)).trim())
})
input.onButtonPressed(Button.A, function () {
    終點跳舞()
})
// 時間到：原地左右轉，車燈換顏色
function 終點跳舞 () {
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    for (let 次 = 0; 次 < 3; 次++) {
        Tinybit.RGB_Car_Big2(255, 0, 255)
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinRight, 200)
        basic.pause(400)
        Tinybit.RGB_Car_Big2(0, 255, 255)
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinLeft, 200)
        basic.pause(400)
    }
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    Tinybit.RGB_Car_Big2(0, 0, 0)
    basic.showIcon(IconNames.Happy)
}
