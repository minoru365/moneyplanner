import SwiftUI
import WidgetKit

private struct NanboWidgetEntry: TimelineEntry {
    let date: Date
}

private struct NanboWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> NanboWidgetEntry {
        NanboWidgetEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (NanboWidgetEntry) -> Void) {
        completion(NanboWidgetEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NanboWidgetEntry>) -> Void) {
        completion(Timeline(entries: [NanboWidgetEntry(date: Date())], policy: .never))
    }
}

private struct NanboComplicationView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode

    @ViewBuilder
    private var markImage: some View {
        if renderingMode == .fullColor {
            Image("NanboMark")
                .resizable()
                .scaledToFill()
                .clipShape(Circle())
        } else {
            Image(systemName: "yensign.circle.fill")
                .resizable()
                .scaledToFit()
                .widgetAccentable()
        }
    }

    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                if renderingMode != .fullColor {
                    AccessoryWidgetBackground()
                }
                markImage
                    .padding(renderingMode == .fullColor ? 0 : 6)
            }
            .accessibilityLabel("NANBOを開く")
        case .accessoryCorner:
            markImage
                .frame(width: 28, height: 28)
                .widgetLabel {
                    Text("NANBO")
                }
                .accessibilityLabel("NANBOを開く")
        case .accessoryInline:
            Label("NANBO", systemImage: "yensign.circle.fill")
        case .accessoryRectangular:
            HStack(spacing: 8) {
                markImage
                    .frame(width: 34, height: 34)
                VStack(alignment: .leading, spacing: 2) {
                    Text("NANBO")
                        .font(.headline)
                        .lineLimit(1)
                    Text("タップして支出を記録")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .accessibilityLabel("NANBOを開いて支出を記録")
        @unknown default:
            markImage
        }
    }
}

@main
struct NanboWatchComplicationWidget: Widget {
    let kind = "NanboWatchComplication"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: NanboWidgetProvider()) { _ in
            NanboComplicationView()
                .containerBackground(for: .widget) {
                    Color.clear
                }
        }
        .configurationDisplayName("NANBO")
        .description("文字盤からタップ1回でNANBOを開いて支出を記録します。")
        .supportedFamilies([
            .accessoryCircular,
            .accessoryCorner,
            .accessoryInline,
            .accessoryRectangular,
        ])
    }
}
