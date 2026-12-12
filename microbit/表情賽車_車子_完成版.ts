// 表情賽車：車子（完成版，老師示範用）
// 跟學生版一樣，另外也收 USB 的指令：在家可以把車子直接插電腦測試。
let 車號 = 1
let 音量 = 15  // 0～255，很小聲；教室要大聲再改大
music.setVolume(音量)
let 彩燈 = Tinybit.RGB_Car_Program()
radio.setGroup(車號)
basic.showNumber(車號)
function 收到 (指令: string) {
    if (指令 == "go") {
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_Run, 255)
        basic.pause(300)
        Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    } else if (指令 == "ready") {
        解鎖了()
    } else if (指令 == "count") {
        倒數()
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

// 按 A 先試跳
input.onButtonPressed(Button.A, function () {
    終點跳舞()
})

// ===== 下面老師做好了，不用改 =====

// 鏡頭認出車主：打勾、綠燈、叮咚
function 解鎖了 () {
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    basic.showIcon(IconNames.Yes)
    燈色(0, 255, 0)
    music.play(music.builtInPlayableMelody(Melodies.BaDing), music.PlaybackMode.InBackground)
}
// 老師按開始：3、2、1，紅燈變綠燈
function 倒數 () {
    for (let 次 = 0; 次 <= 2; 次++) {
        basic.showNumber(3 - 次)
        燈色(255, 0, 0)
        music.playTone(659, 150)
        basic.pause(100) // 數字約 0.75 秒＋嗶 0.15 秒＋0.1 秒＝每拍 1 秒，跟網頁同步
    }
    basic.showArrow(ArrowNames.North)
    燈色(0, 255, 0)
    music.playTone(988, 100)
}
// 時間到：停車，原地轉圈跳舞、彩虹燈、放音樂
function 終點跳舞 () {
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    music.play(music.builtInPlayableMelody(Melodies.Entertainer), music.PlaybackMode.InBackground)
    彩燈.showRainbow(1, 360)
    for (let 次 = 0; 次 < 3; 次++) {
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinRight, 200)
        for (let 格 = 0; 格 < 6; 格++) {
            彩燈.rotate(1)
            彩燈.show()
            Tinybit.RGB_Car_Big2(randint(0, 255), randint(0, 255), randint(0, 255))
            basic.pause(70)
        }
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinLeft, 200)
        for (let 格 = 0; 格 < 6; 格++) {
            彩燈.rotate(1)
            彩燈.show()
            basic.pause(70)
        }
    }
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    music.stopAllSounds()
    basic.showIcon(IconNames.Happy)
    燈色(0, 0, 0)
}
// 車頭大燈和車底彩燈一起換顏色
function 燈色 (紅: number, 綠: number, 藍: number) {
    Tinybit.RGB_Car_Big2(紅, 綠, 藍)
    彩燈.showColor(neopixel.rgb(紅, 綠, 藍))
}
