// 人臉解鎖車：車子程式
// 老師電腦的網頁認出是誰，經過 USB 轉接板用無線電送到車子（不用藍牙，音樂和彩色燈都能用）。
// 在家測試：車子直接插電腦 USB，網頁一樣能送（這個程式也收 USB 的指令）。
// 收到的指令長這樣：「2:own:XIUPING」＝2 號車的主人來了；「2:bad:MING」＝不是主人；「2:zz」＝沒人
// 搖頭賽車：「2:ready」＝倒數 3 秒；「2:go」＝往前衝一下（甩一次頭送一次）；「2:end」＝這輪結束
// 「2:scan」＝有人坐上來、正在認；「2:reg:數字」＝登記中，外圈哪幾顆燈要亮；「2:ok:MING」＝登記完成
let 車號 = 1        // ← 改成你的車號（1～5）
let 音量 = 120      // 0～255，太吵就改小
let 指令 = ""
let 名字 = ""
let 掃描中 = false
let 待走 = 0       // 還沒走完的步數（甩太快會累積）
let 每步毫秒 = 100 // ← 一步走多久，車子跑太遠就改小、太近就改大
let 第幾顆 = 0
// LED 外圈 16 顆，順時針從左上角開始（跟網頁的刻度圈同一個方向）
const 外圈X = [0, 1, 2, 3, 4, 4, 4, 4, 4, 3, 2, 1, 0, 0, 0, 0]
const 外圈Y = [0, 0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 4, 4, 3, 2, 1]
radio.setGroup(1)  // 跟轉接板同一組
music.setVolume(音量)
const 彩燈 = Tinybit.RGB_Car_Program()
Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
Tinybit.RGB_Car_Big2(0, 0, 0)
彩燈.clear()
彩燈.show()
basic.showNumber(車號)
basic.showIcon(IconNames.Asleep)

function 收到(字: string) {
    const 段 = 字.trim().split(":")
    if (段.length < 2 || parseInt(段[0]) != 車號) return
    名字 = 段.length > 2 ? 段[2] : ""
    if (段[1] == "reg") {
        // 登記進度直接畫，不排隊（轉頭時會一直送）
        掃描中 = false
        畫外圈(parseInt(名字))
        return
    }
    if (段[1] == "scan") { 掃描中 = true; return }
    if (段[1] == "go") { 待走 += 1; return }
    掃描中 = false
    指令 = 段[1]
}
radio.onReceivedString(function (字) {
    收到(字)
})
serial.onDataReceived(serial.delimiters(Delimiters.NewLine), function () {
    收到(serial.readUntil(serial.delimiters(Delimiters.NewLine)))
})

// 登記中：網頁那圈刻度亮到哪，LED 外圈就亮到哪；車燈變藍
function 畫外圈(遮罩: number) {
    basic.clearScreen()
    for (let j = 0; j < 16; j++) {
        if ((遮罩 >> j) & 1) led.plot(外圈X[j], 外圈Y[j])
    }
    Tinybit.RGB_Car_Big2(0, 80, 255)
}

// 登記完成：打勾、叮咚、往前小跳一下
function 記住了() {
    for (let j = 0; j < 16; j++) led.plot(外圈X[j], 外圈Y[j])
    彩燈.showColor(neopixel.colors(NeoPixelColors.Green))
    Tinybit.RGB_Car_Big2(0, 255, 80)
    music.play(music.builtInPlayableMelody(Melodies.BaDing), music.PlaybackMode.InBackground)
    basic.pause(300)
    basic.showIcon(IconNames.Yes)
    Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_Run, 160, 160)
    basic.pause(150)
    停()
    basic.showString(名字)
    彩燈.clear()
    彩燈.show()
    Tinybit.RGB_Car_Big2(0, 0, 0)
    basic.showIcon(IconNames.Asleep)
}

// 賽車：倒數 3、2、1，車燈從紅變綠
function 準備() {
    待走 = 0
    for (let n = 3; n >= 1; n--) {
        basic.showNumber(n, 0)
        彩燈.showColor(neopixel.colors(NeoPixelColors.Red))
        Tinybit.RGB_Car_Big2(255, 0, 0)
        music.playTone(659, 150)
        basic.pause(800)
    }
    basic.showArrow(ArrowNames.North, 0)
    彩燈.showColor(neopixel.colors(NeoPixelColors.Green))
    Tinybit.RGB_Car_Big2(0, 255, 0)
    music.playTone(988, 300)
}

// 這輪結束：停車、笑臉
function 結束() {
    待走 = 0
    停()
    彩燈.clear()
    彩燈.show()
    Tinybit.RGB_Car_Big2(0, 0, 0)
    basic.showIcon(IconNames.Happy)
}

function 停() {
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
}

// 主人來了：開機音樂、彩虹燈轉、原地轉一圈、捲出名字
function 歡迎() {
    basic.showIcon(IconNames.Yes, 0)
    music.play(music.builtInPlayableMelody(Melodies.PowerUp), music.PlaybackMode.InBackground)
    彩燈.showRainbow(1, 360)
    Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_SpinRight, 200, 200)
    for (let i = 0; i < 24; i++) {
        彩燈.rotate(1)
        彩燈.show()
        Tinybit.RGB_Car_Big2((i * 40) % 256, 255 - (i * 30) % 256, (i * 70) % 256)
        basic.pause(45)
    }
    停()
    // 點頭兩下
    for (let i = 0; i < 2; i++) {
        Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_Run, 180, 180)
        basic.pause(120)
        Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_Back, 180, 180)
        basic.pause(120)
    }
    停()
    music.play(music.builtInPlayableMelody(Melodies.Entertainer), music.PlaybackMode.InBackground)
    彩燈.showColor(neopixel.colors(NeoPixelColors.Green))
    Tinybit.RGB_Car_Big2(0, 255, 80)
    basic.showString(名字)
    music.stopAllSounds()
    basic.showIcon(IconNames.Happy)
}

// 不是主人：警報、紅藍警車燈、往後退、顯示是誰
function 警報() {
    basic.showIcon(IconNames.No, 0)
    Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_Back, 200, 200)
    for (let i = 0; i < 8; i++) {
        if (i == 3) 停()
        if (i % 2 == 0) {
            彩燈.showColor(neopixel.colors(NeoPixelColors.Red))
            Tinybit.RGB_Car_Big2(255, 0, 0)
            music.playTone(988, 140)
        } else {
            彩燈.showColor(neopixel.colors(NeoPixelColors.Blue))
            Tinybit.RGB_Car_Big2(0, 0, 255)
            music.playTone(659, 140)
        }
    }
    停()
    // 生氣地左右甩頭
    for (let i = 0; i < 3; i++) {
        Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_SpinLeft, 200, 200)
        basic.pause(110)
        Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_SpinRight, 200, 200)
        basic.pause(110)
    }
    停()
    彩燈.showColor(neopixel.colors(NeoPixelColors.Red))
    Tinybit.RGB_Car_Big2(255, 0, 0)
    basic.showString(名字 == "" ? "WHO?" : 名字 + "?")
    basic.showIcon(IconNames.Angry)
}

// 沒人：燈熄掉、睡覺
function 睡覺() {
    停()
    彩燈.clear()
    彩燈.show()
    Tinybit.RGB_Car_Big2(0, 0, 0)
    basic.showIcon(IconNames.Asleep)
}

basic.forever(function () {
    if (指令 == "") return
    const 這次 = 指令
    指令 = ""
    if (這次 == "own") 歡迎()
    else if (這次 == "bad") 警報()
    else if (這次 == "zz") 睡覺()
    else if (這次 == "ok") 記住了()
    else if (這次 == "ready") 準備()
    else if (這次 == "end") 結束()
})

// 正在認人：LED 外圈一顆亮點一直繞（像手機 Face ID 在轉）
basic.forever(function () {
    if (!掃描中) return
    basic.clearScreen()
    led.plot(外圈X[第幾顆], 外圈Y[第幾顆])
    led.plot(外圈X[(第幾顆 + 15) % 16], 外圈Y[(第幾顆 + 15) % 16])
    Tinybit.RGB_Car_Big2(0, 120, 180)
    第幾顆 = (第幾顆 + 1) % 16
    basic.pause(50)
})

// 賽車：有步數就往前走，走完就停
basic.forever(function () {
    if (待走 <= 0) return
    待走 -= 1
    Tinybit.CarCtrlSpeed2(Tinybit.CarState.Car_Run, 200, 200)
    basic.pause(每步毫秒)
    if (待走 <= 0) 停()
})
