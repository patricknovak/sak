import WidgetKit
import SwiftUI

// What Super Pools puts outside the app. Today: the game night on the Lock Screen and in the Dynamic Island.
@main
struct SuperPoolsWidgets: WidgetBundle {
    var body: some Widget {
        NightLiveActivity()
    }
}
