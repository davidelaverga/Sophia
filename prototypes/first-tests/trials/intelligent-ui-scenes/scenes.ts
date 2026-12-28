/** Six scenes. Every `program` is OpenUI Lang written by hand; no model produced it. All project facts are made up. */
export type Scene = {
  id: string
  place: 'conversation' | 'studio'
  shape: 'inline' | 'beside' | 'voice' | 'panel' | 'canvas'
  tab: string
  ask: string
  say: string
  where: string
  notice: string
  /** Sophia's canned line once a button in the view sends something back. */
  back: string
  program: string
}

const status = `root = Col([steps, detail, settle], 4)
$at = 2
$who = ""
steps = Grid(@Each(road, "s", Pressable([Col([Row([Icon(s.icon, "sm", s.tone), Text(s.name, "sm", null, "semibold")], 1.5), Caption(s.when)], 0.5)], @Set($at, s.n), $at == s.n, 3, s.n == 2 ? "purple" : "surface", "lg")), 5, 116, 2)
road = [{n: 0, name: "Idea", when: "2 Dec", icon: "check", tone: "success", text: "You wanted people to ask for days off without writing an email.", by: "Written with you"}, {n: 1, name: "Design", when: "B2, 18 Dec", icon: "check", tone: "success", text: "The request form is on its second version. Li tried it on a phone and had one comment, now fixed.", by: "Li and Sophia"}, {n: 2, name: "Decision", when: "Waiting for you", icon: "circle-dot", tone: "purple", text: "Nobody has said who approves a request when Noor is away. The build can't start without that rule.", by: "Asked by Noor yesterday"}, {n: 3, name: "Build", when: "From 4 January", icon: "circle", tone: "faint", text: "The form, the approval and the calendar entry. Everything it needs is ready except the approval rule.", by: "Not started"}, {n: 4, name: "Launch", when: "Late January", icon: "circle", tone: "faint", text: "The first ten people use it for two weeks before everyone else gets it.", by: "Not started"}]
now = @Find(road, "n", $at)
detail = Col([Text(now.text, "md"), Caption(now.by)], 1)
settle = Card([Title("Who approves when Noor is away?", "sm"), RadioGroup($who, [{value: "deputy", label: "A deputy Noor picks", description: "Requests never wait. Noor has to name someone once."}, {value: "wait", label: "Nobody, it waits", description: "Simplest to build. A request can sit for a week."}, {value: "auto", label: "Short ones pass on their own", description: "One or two days go through. Longer ones wait for Noor."}], null, "cards"), effect, send], "soft", 3, 4)
effect = $who == "" ? null : Row([Icon("clock", "sm", "purple"), Text($who == "deputy" ? "Adds **one day** of work." : $who == "wait" ? "Adds **no work**. People may have to plan without an answer." : "Adds **two days** of work.", "sm")], 2)
send = $who == "" ? null : Button("Settle it and tell Noor", @ToAssistant($who == "deputy" ? "Use a deputy that Noor picks, and tell Noor" : $who == "wait" ? "Let requests wait for Noor, and tell Noor" : "Let one or two days pass on their own, and tell Noor"))`

const launch = `root = Col([answer, bar, pieces, crew, send], 5)
$out = []
$people = 1
$spare = 3
list = [{name: "Request form", days: 4, why: "Nothing works without it"}, {name: "Approval rule", days: 3, why: "Nothing works without it"}, {name: "Calendar entry", days: 6, why: "Saves everyone a second step"}, {name: "Message to the team", days: 3, why: "People can also look it up"}, {name: "Team overview", days: 5, why: "Useful once ten people are in"}, {name: "Export for payroll", days: 4, why: "Needed at the end of February"}]
kept = @Filter(@Each(list, "p", {name: p.name, days: p.days, on: !@Includes($out, p.name)}), "on", "==", true)
days = @Ceil(@Sum(kept.days) / $people) + $spare
end = @AddDays("2027-01-04", days - 1 + 2 * @Floor((days - 1) / 5))
when = @Split(@FormatDate(end, "long"), ",")
day = @Split(when[1], " ")
gap = @DaysBetween(end, "2027-01-29")
answer = Row([Col([Caption("Ready on"), Title(when[0] + " " + day[1] + " " + day[0], "xl")], 0.5), Spacer(), Badge(gap >= 0 ? (gap == 0 ? "Just in time" : @Plural(gap, "day") + " to spare") : @Plural(0 - gap, "day") + " late", gap >= 0 ? "success" : "warning")], 3, "end", null, true)
bar = Col([Box([Box([], null, null, null, gap >= 0 ? "chart2" : "chart4", "full", null, @Clamp(@DaysBetween("2027-01-04", end) / 45 * 100, 3, 100) + "%", 12)], "row", 0, 0, "surface", "full", null, "100%", 12), Row([Box([Caption("4 January")], null, null, null, null, null, null, "55.5%"), Text("▲ 29 January, your date", "xs", null, "medium")], 0)], 1.5)
pieces = Col([Title("What goes in", "sm"), Grid(@Each(list, "p", Pressable([Row([Icon(@Includes($out, p.name) ? "circle" : "circle-check", "sm", @Includes($out, p.name) ? "faint" : "purple"), Col([Text(p.name, "sm", @Includes($out, p.name) ? "muted" : null, "medium", null, @Includes($out, p.name)), Caption(p.why)], 0.25), Spacer(), Text(@Plural(p.days, "day"), "sm", "muted", null, null, null, true)], 2.5)], @Set($out, @Toggle($out, p.name)), !@Includes($out, p.name), 2.5, @Includes($out, p.name) ? null : "surface", "lg")), 2, 240, 2)], 2.5)
crew = Grid([Slider($people, 1, 3, 1, "People building", null, [{value: 1, label: "1"}, {value: 2, label: "2"}, {value: 3, label: "3"}]), Slider($spare, 0, 10, 1, "Spare days for surprises", " days")], 2, 220, 6)
send = Row([Button("Make this the plan", @ToAssistant("Make this the plan: " + @Join(kept.name) + ". " + @Plural($people, "person", "people") + " building, ready on " + day[1] + " " + day[0])), Button("Start over", @Reset($out, $people, $spare), "ghost")], 2, null, null, true)`

const rehearse = `root = Col([top, points, cards, after], 5)
$left = 90
$q = 0
$said = []
$felt = ""
top = Grid([Timer($left, "Your opening"), Col([Text($left == 90 ? "Start when you like. I'll listen for these three." : $left == 0 ? "Time. Which one did you skip?" : @Count($said) == 3 ? "All three are in. Land it." : "Still to say: " + @Join(@Filter(@Each(three, "t", {short: t.short, open: !@Includes($said, t.short)}), "open", "==", true).short) + ".", "md", null, "medium"), Caption("Tick them yourself here. Live, Sophia would tick them as she hears them.")], 1)], 2, 240, 5)
three = [{short: "the problem", text: "Asking for a day off takes four emails"}, {short: "the change", text: "One form, one answer, one calendar entry"}, {short: "the ask", text: "Ten people for a two-week trial"}]
points = Col(@Each(three, "t", Pressable([Row([Icon(@Includes($said, t.short) ? "circle-check" : "circle", "md", @Includes($said, t.short) ? "success" : "faint"), Text(t.text, "md", @Includes($said, t.short) ? "muted" : null)], 3)], @Set($said, @Toggle($said, t.short)), @Includes($said, t.short), 2.5, "surface", "lg")), 1.5)
hard = [{q: "Why not keep using email?", a: "Because nobody can see who is away. Last month two people were off on the same launch day."}, {q: "What if my manager never answers?", a: "Say what you decided: a deputy answers after one day. If it isn't decided yet, say so."}, {q: "How much work is it for us?", a: "Ten minutes for each person, once. Then it runs without you."}]
cards = Col([Row([Title("Questions they may ask", "sm"), Spacer(), IconButton("chevron-left", @Set($q, @Clamp($q - 1, 0, 2)), "Previous question"), Caption(($q + 1) + " of 3"), IconButton("chevron-right", @Set($q, @Clamp($q + 1, 0, 2)), "Next question")], 2), Flashcard(hard[$q].q, hard[$q].a, "Answer out loud, then turn it")], 2)
after = Row([Text("How did that feel?", "sm", "muted"), Button("Again, slower", Action([@Reset($left, $said), @ToAssistant("Let's go again, slower this time")]), "outline", null, "sm"), Button("Ask me something harder", @ToAssistant("Ask me something harder"), "outline", null, "sm")], 2, null, null, true)`

const tune = `root = Col([words, color, shape, show, keep], 5)
$title = "Request time off"
$accent = "#1d1b22"
$round = 8
$air = 22
$days = true
$note = true
words = RadioGroup($title, ["Request time off", "Take a break", "When are you away?"], "The headline", "list")
color = Col([Title("The button", "sm"), Row(@Each(inks, "c", Pressable([Row([Box([$accent == c ? Icon("check", "sm", "#ffffff") : null], null, null, null, c, "full", null, 32, 32, null, "center", "center")])], @Set($accent, c), $accent == c, 1, null, "full")), 1)], 1.5)
inks = ["#1d1b22", "#5546b8", "#0f6b5b", "#965328", "#a8375a"]
shape = Col([Slider($round, 0, 28, 1, "Corners", " px"), Slider($air, 10, 40, 1, "Room to breathe", " px")], 5)
show = Col([Checkbox($days, "Show the days left"), Checkbox($note, "Ask for a note")], 2)
keep = Row([Button("Keep as B3", @ToAssistant("Keep this as B3: “" + $title + "”, corners " + $round + " px, spacing " + $air + " px")), Button("Back to B2", @Reset($title, $accent, $round, $air, $days, $note), "ghost")], 2, null, null, true)`

const mix = `root = Col([three, mixer], 5)
$layout = "Form"
$color = "Paper"
$voice = "Plain"
three = Grid(@Each(ways, "w", Pressable([Col([Box([w.art], null, null, 3, w.ground, "md", null, "100%", 124, null, "center", "center"), Title(w.name, "sm"), Caption(w.idea)], 2)], Action([@Set($layout, w.layout), @Set($color, w.color), @Set($voice, w.voice)]), $layout == w.layout && $color == w.color && $voice == w.voice, 2.5, null, "xl")), 3, 200, 3)
ways = [{name: "A. The form", idea: "Fast if you know your dates", layout: "Form", color: "Paper", voice: "Plain", ground: "#fbf8f3", art: artA}, {name: "B. The calendar", idea: "See who else is away first", layout: "Calendar", color: "Forest", voice: "Warm", ground: "#e9f2ee", art: artB}, {name: "C. One sentence", idea: "Say it, and Finch fills it in", layout: "Sentence", color: "Violet", voice: "Brief", ground: "#efebfa", art: artC}]
artA = Svg([Rect(8, 6, 70, 10, "#1d1b22", null, null, 1, 3), Rect(8, 26, 84, 16, "#ffffff", "#d9d3c7", 1, 1, 4), Rect(8, 48, 84, 28, "#ffffff", "#d9d3c7", 1, 1, 4), Rect(104, 26, 48, 50, "#ffffff", "#d9d3c7", 1, 1, 6), Rect(8, 84, 40, 12, "#1d1b22", null, null, 1, 6)], "0 0 160 100", "A form with a summary beside it", 170)
artB = Svg(@Concat([Rect(8, 6, 60, 10, "#0f6b5b", null, null, 1, 3)], @Each(@Range(0, 21), "i", Rect(8 + (i % 7) * 21, 26 + @Floor(i / 7) * 24, 17, 18, i >= 7 && i <= 11 ? "#0f6b5b" : "#ffffff", "#bcd4ca", 1, 1, 4))), "0 0 160 100", "A calendar with five days marked", 170)
artC = Svg([Rect(8, 30, 144, 36, "#ffffff", "#c9bff0", 1, 1, 18), Rect(24, 44, 76, 8, "#5546b8", null, null, 1, 4), Circle(134, 48, 10, "#5546b8")], "0 0 160 100", "One text box", 170)
mixer = Grid([preview, knobs], 2, 280, 6)
knobs = Col([Title("Or take a piece from each", "sm"), Col([Text("Layout", "sm", "muted"), SegmentedControl($layout, ["Form", "Calendar", "Sentence"], true)], 1.5), Col([Text("Colour", "sm", "muted"), SegmentedControl($color, ["Paper", "Forest", "Violet"], true)], 1.5), Col([Text("Voice", "sm", "muted"), SegmentedControl($voice, ["Plain", "Warm", "Brief"], true)], 1.5), Button("Make this one real", @ToAssistant("Design this one: " + @Lower($layout) + " layout, " + @Lower($color) + " colours, " + @Lower($voice) + " words"))], 4)
ground = $color == "Paper" ? "#fbf8f3" : $color == "Forest" ? "#e9f2ee" : "#efebfa"
main = $color == "Paper" ? "#1d1b22" : $color == "Forest" ? "#0f6b5b" : "#5546b8"
line = $voice == "Plain" ? "Request time off" : $voice == "Warm" ? "You've earned a break" : "Away"
press = $voice == "Plain" ? "Send request" : $voice == "Warm" ? "Ask Noor" : "Send"
preview = Box([Text("Finch", "xs", main, "semibold"), Title(line, "lg"), body, Spacer(), Box([Text(press, "sm", "#ffffff", "medium")], "row", null, 2.5, main, "full", null, 132, null, null, "center", "center")], "col", 3, 5, ground, "xl", null, "100%", 306)
body = $layout == "Form" ? asForm : $layout == "Calendar" ? asDays : asLine
asForm = Row([Box([Caption("Dates"), Text("11 to 15 January", "sm", null, "medium")], null, 0.5, 3, "#ffffff", "md", null, null, null, 1), Box([Title("5 days", "sm"), Caption("18 left")], null, 0.5, 3, "#ffffff", "md", null, 92)], 2, "stretch")
asDays = Col([Grid(@Each(@Range(11, 25), "d", Box([Text(d + "", "xs", d >= 11 && d <= 15 ? "#ffffff" : "muted", "medium")], null, null, 1, d >= 11 && d <= 15 ? main : "#ffffff", "sm", null, null, null, null, "center", "center")), 7, null, 1), Caption("Sam is away on 14 January too")], 2)
asLine = Box([Text("I'd like 11 to 15 January off, back on Monday", "md"), Caption("Finch reads the dates and asks Noor")], null, 1, 4, "#ffffff", "xl")`

const flow = `root = Col([switches, Grid([path, screen], 2, 270, 6)], 4)
$away = false
$no = false
$at = 0
switches = Row([Text("What if", "sm", "muted"), Pressable([Row([Icon($away ? "circle-check" : "circle", "sm", $away ? "purple" : "faint"), Text("Noor is away", "sm", null, "medium")], 1.5)], Action([@Set($away, !$away), @Set($at, 1)]), $away, 2, "surface", "full"), Pressable([Row([Icon($no ? "circle-check" : "circle", "sm", $no ? "purple" : "faint"), Text("The answer is no", "sm", null, "medium")], 1.5)], Action([@Set($no, !$no), @Set($at, 2)]), $no, 2, "surface", "full")], 2, null, null, true)
s0 = {n: 0, icon: "send", who: "Li", what: "Sends the request", drawn: true, head: "Sent to Noor", text: "11 to 15 January. You'll hear back by tomorrow.", foot: "Take it back"}
s1 = $away ? {n: 1, icon: "user-round-x", who: "Noor's deputy", what: "Gets it after a day", drawn: false, head: "", text: "Nobody has drawn what a deputy sees, or how they learn they are one.", foot: ""} : {n: 1, icon: "bell", who: "Noor", what: "Gets one message", drawn: true, head: "Li asks for 5 days", text: "11 to 15 January. Sam is away on the 14th too.", foot: "Answer"}
s2 = $no ? {n: 2, icon: "circle-x", who: $away ? "Noor's deputy" : "Noor", what: "Says no", drawn: false, head: "", text: "The form can say no, but it never asks why. Li would see a refusal with no reason.", foot: ""} : {n: 2, icon: "circle-check", who: $away ? "Noor's deputy" : "Noor", what: "Says yes", drawn: true, head: "Approved", text: "Li knows. The team calendar has it.", foot: "Undo for 10 minutes"}
s3 = $no ? {n: 3, icon: "message-circle", who: "Li", what: "Picks other dates", drawn: false, head: "", text: "There is no way back to the form with the first dates kept.", foot: ""} : {n: 3, icon: "calendar-check", who: "Everyone", what: "Sees it in the calendar", drawn: true, head: "Li is away", text: "11 to 15 January, back on Monday 18.", foot: "Open calendar"}
all = [s0, s1, s2, s3]
now = all[$at]
missing = @Count(@Filter(all, "drawn", "==", false))
path = Col([Col(@Each(all, "s", Pressable([Row([Box([Icon(s.icon, "sm", s.drawn ? "purple" : "warning")], null, null, 2, s.drawn ? "purple" : "warning", "full", null, 36, 36, null, "center", "center"), Col([Text(s.what, "sm", null, "semibold"), Caption(s.who)], 0.25), Spacer(), s.drawn ? null : Badge("Missing", "warning")], 3)], @Set($at, s.n), $at == s.n, 2.5, $at == s.n ? "surface" : null, "lg")), 1), Text(missing == 0 ? "Every screen on this path exists." : "**" + @Plural(missing, "screen") + "** on this path " + (missing == 1 ? "is" : "are") + " missing.", "sm", missing == 0 ? "muted" : "warning")], 3)
screen = Col([Caption(now.who + " sees"), now.drawn ? drawn : gap], 2)
drawn = Box([Row([Text("Finch", "xs", "purple", "semibold"), Spacer(), Caption("now")], 2), Title(now.head, "md"), Text(now.text, "sm", "muted"), Spacer(), Box([Text(now.foot, "sm", "#ffffff", "medium")], "row", null, 2.5, "ink", "full", null, "100%", null, null, "center", "center")], "col", 2, 5, "#fbf8f3", "xl", true, "100%", 230)
gap = Box([Icon("square-dashed", "lg", "warning"), Text(now.text, "sm"), Spacer(), Button("Draw this screen", @ToAssistant("Draw the missing screen: " + now.who + ", " + @Lower(now.what)))], "col", 2.5, 5, "warning", "xl", null, "100%", 230)`

export const scenes: Scene[] = [
  {
    id: 'status', place: 'conversation', shape: 'inline', tab: 'Where is Finch?', ask: 'Where is Finch?',
    say: 'One decision away from being built, and it’s yours. The rest is ready.',
    where: 'Inside the chat, under her sentence',
    notice: 'The answer holds the next step. Tap a stage to read about it, then settle the open question without leaving the chat.',
    back: 'Done. I wrote the rule into the plan, and Noor will see it when they’re back at their desk.',
    program: status,
  },
  {
    id: 'launch', place: 'conversation', shape: 'beside', tab: 'Can we make the date?', ask: 'Can Finch be ready by 29 January?',
    say: 'Not with everything in it. One person building it all ends in February. Take something out or add someone, and watch the date.',
    where: 'Beside the chat, with room to work',
    notice: 'You can try ten plans without asking ten questions. The date is worked out on the page, so no model runs when you move something.',
    back: 'That’s the plan now. I moved what you took out to February, so nothing is lost.',
    program: launch,
  },
  {
    id: 'rehearse', place: 'conversation', shape: 'voice', tab: 'Rehearse with me', ask: 'Rehearse Thursday’s pitch with me',
    say: 'Ninety seconds for the opening. I’ll keep the time, you keep going.',
    where: 'Under her light, while you talk',
    notice: 'In voice, the view holds what you’d otherwise have to remember: the time, the three points, the hard questions.',
    back: 'Good. Take a breath first. I’ll start the clock when you do.',
    program: rehearse,
  },
  {
    id: 'tune', place: 'studio', shape: 'panel', tab: 'Let me adjust it', ask: 'Let me play with this one a little',
    say: 'These are the things worth moving on this screen. It changes as you do.',
    where: 'A panel beside the design',
    notice: 'Sophia writes the controls for this design, so there are six that matter instead of a full toolbar. Move one and the design follows.',
    back: 'Saved as B3. B2 is still there if you want it back.',
    program: tune,
  },
  {
    id: 'mix', place: 'studio', shape: 'canvas', tab: 'Show me three directions', ask: 'Show me three directions for this',
    say: 'A is the quickest, B shows who else is away, C lets you just say it. You can also take a piece from each.',
    where: 'On the canvas, instead of the design',
    notice: 'You choose by trying. The mix is a sketch drawn from simple blocks; the real screen comes after you pick.',
    back: 'On it. I’ll put the finished screen next to B2 so you can compare them.',
    program: mix,
  },
  {
    id: 'flow', place: 'studio', shape: 'canvas', tab: 'What happens after Send?', ask: 'What happens after someone presses Send?',
    say: 'Four steps when all goes well. Try the two switches: that’s where screens are missing.',
    where: 'On the canvas, instead of the design',
    notice: 'It finds what nobody has drawn. Switch on “Noor is away” or “The answer is no” and the gaps appear.',
    back: 'I’ll draw it in the style of B2 and add it to the flow.',
    program: flow,
  },
]
