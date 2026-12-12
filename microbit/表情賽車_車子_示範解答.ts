// 表情賽車：車子（示範解答：簡單版終點跳舞）
// 網頁看你的表情，做對了就用無線電送「go」給車子，車子往前衝一步。
// 你的任務：做一個自己的積木（函式）叫「終點跳舞」
//   1. 進階 → 函式 → 建立一個函式，名字打「終點跳舞」
//   2. 把你設計的舞步放進去（轉圈、表情、聲音、車燈都可以）
//   3. 收到「end」那格、按鈕 A 那格，都放「呼叫 終點跳舞」
let 車號 = 1
let 音量 = 15  // 0～255，很小聲；教室要大聲再改大
music.setVolume(音量)
let 彩燈 = Tinybit.RGB_Car_Program()
radio.setGroup(車號)
basic.showNumber(車號)
radio.onReceivedString(function (receivedString) {
    if (receivedString == "go") {
        // 做對表情：往前衝一步（比賽規定 300 毫秒，大家都一樣）
        Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_Run, 255)
        basic.pause(300)
        Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
    } else if (receivedString == "ready") {
        解鎖了()
    } else if (receivedString == "count") {
        倒數()
    } else if (receivedString == "end") {
        終點跳舞()
    }
})
// 按 A 先試跳
input.onButtonPressed(Button.A, function () {
    終點跳舞()
})

// 我的終點跳舞：笑臉、音樂、左轉一秒、右轉一秒、停
function 終點跳舞 () {
    basic.showIcon(IconNames.Happy)
    music.play(music.builtInPlayableMelody(Melodies.Entertainer), music.PlaybackMode.InBackground)
    Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinLeft, 150)
    basic.pause(1000)
    Tinybit.CarCtrlSpeed(Tinybit.CarState.Car_SpinRight, 150)
    basic.pause(1000)
    Tinybit.CarCtrl(Tinybit.CarState.Car_Stop)
}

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
// 車頭大燈和車底彩燈一起換顏色
function 燈色 (紅: number, 綠: number, 藍: number) {
    Tinybit.RGB_Car_Big2(紅, 綠, 藍)
    彩燈.showColor(neopixel.rgb(紅, 綠, 藍))
}
