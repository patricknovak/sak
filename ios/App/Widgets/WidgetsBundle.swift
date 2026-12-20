import WidgetKit
import SwiftUI

// What Super Pools puts outside the app: the game night on the Lock Screen and in the Dynamic Island, and the
// Home Screen and Lock Screen widget with a member's place and the next deadline.
@main
struct SuperPoolsWidgets: WidgetBundle {
    var body: some Widget {
        NightLiveActivity()
        GlanceWidget()
    }
}
