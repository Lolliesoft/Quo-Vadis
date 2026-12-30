using System.Runtime.InteropServices;
using System.Text.Json;

namespace PlanMyWeek.Windows;

// Only summaries prepared by the public-entry filter enter these windows.
// They are transient views, never a separate store or a second diary editor.
internal sealed record DesktopLine(string Label, string Target, bool Heading = false)
{
    public override string ToString() => Heading ? "—  " + Label + "  —" : "    " + Label;
}
internal sealed record DesktopCard(string Key, string Heading, string Target,
    DesktopLine[]? Rows = null, string? Body = null, string? Colour = null, DesktopLine[]? WeeklyRows = null);

internal sealed partial class PlannerWindow
{
    static readonly JsonSerializerOptions DesktopJson = new(JsonSerializerDefaults.Web);
    readonly Dictionary<string, DesktopPanel> panels = [];
    DesktopLine[] trayUpcoming = [], trayFocus = [];
    const int CaptureKey = 0x504D, WmHotkey = 0x0312;
    bool captureRegistered;
    [DllImport("user32.dll")]
    static extern bool RegisterHotKey(IntPtr hWnd, int id, uint modifiers, uint key);
    [DllImport("user32.dll")]
    static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    bool EnableCapture() => captureRegistered || (captureRegistered = !test && IsHandleCreated &&
        RegisterHotKey(Handle, CaptureKey, 0x4003, (uint)Keys.N)); // Alt, Ctrl, no repeat
    void DisableCapture()
    {
        if (captureRegistered && IsHandleCreated) UnregisterHotKey(Handle, CaptureKey);
        captureRegistered = false;
    }
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if (settings?.Capture == true) EnableCapture();
    }
    protected override void OnHandleDestroyed(EventArgs e)
    {
        DisableCapture();
        base.OnHandleDestroyed(e);
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmHotkey && m.WParam == CaptureKey && captureRegistered)
        {
            Navigate("quickAdd");
            return;
        }
        base.WndProc(ref m);
    }

    void PopulateTray()
    {
        var items = tray.ContextMenuStrip!.Items;
        while (items.Count > 0) items[0].Dispose();
        items.Add("Open PlanMyWeek", null, (_, _) => RestoreWindow());
        if (!locked)
        {
            items.Add("Quick capture", null, (_, _) => Navigate("quickAdd"));
            items.Add("Today", null, (_, _) => Navigate("today"));
            if (settings.Tray && settings.Agenda)
            {
                Group("Upcoming appointments", trayUpcoming);
                Group("Unfinished Focus today", trayFocus);
            }
        }
        items.Add(new ToolStripSeparator());
        items.Add("Exit", null, (_, _) => { exit = true; Close(); });

        void Group(string heading, DesktopLine[] rows)
        {
            items.Add(new ToolStripSeparator());
            items.Add(new ToolStripMenuItem(heading) { Enabled = false });
            if (rows.Length == 0) items.Add(new ToolStripMenuItem("None") { Enabled = false });
            foreach (var row in rows.Take(5))
            {
                string label = row.Label.Length > 64 ? row.Label[..63] + "…" : row.Label;
                items.Add(label.Replace("&", "&&"), null, (_, _) => Navigate(row.Target));
            }
            if (rows.Length > 5) items.Add("Show all", null, (_, _) => Navigate("today"));
        }
    }

    string UpdateDesktopPanels(JsonElement c)
    {
        var cards = c.GetProperty("cards").Deserialize<DesktopCard[]>(DesktopJson) ?? [];
        string? launch = c.GetProperty("launch").GetString();
        if (settings.Tray && settings.Agenda)
        {
            trayUpcoming = c.GetProperty("upcoming").Deserialize<DesktopLine[]>(DesktopJson) ?? [];
            trayFocus = c.GetProperty("focus").Deserialize<DesktopLine[]>(DesktopJson) ?? [];
        }
        // A note deleted, moved or made private immediately disappears.
        foreach (var pair in panels.ToArray())
            if (!cards.Any(card => card.Key == pair.Key)) pair.Value.Close();
        foreach (var card in cards)
        {
            if (!panels.TryGetValue(card.Key, out var panel))
            {
                if (test || card.Key != launch || locked) continue;
                panel = new DesktopPanel(Icon, card, Navigate);
                panel.FormClosed += (_, _) => panels.Remove(card.Key);
                panels.Add(card.Key, panel);
            }
            panel.Populate(card);
            if (!locked && launch == card.Key)
            {
                if (!panel.Visible) panel.Show();
                if (panel.WindowState == FormWindowState.Minimized) panel.WindowState = FormWindowState.Normal;
                panel.Activate();
            }
        }
        return JsonSerializer.Serialize(new { ok = true, panels = panels.Keys.ToArray() });
    }
}

internal sealed class DesktopPanel : Form
{
    DesktopCard? current;
    bool showLists;
    readonly Label title = new() { Dock = DockStyle.Top, Height = 44, TextAlign = ContentAlignment.MiddleLeft,
        AutoEllipsis = true, UseMnemonic = false };
    readonly ListBox entries = new() { Dock = DockStyle.Fill, BorderStyle = BorderStyle.None,
        IntegralHeight = false, HorizontalScrollbar = true, AccessibleName = "Diary items" };
    readonly TextBox note = new() { Dock = DockStyle.Fill, BorderStyle = BorderStyle.None, Multiline = true,
        ReadOnly = true, ScrollBars = ScrollBars.Vertical, AccessibleName = "Pinned writing" };
    public DesktopPanel(Icon? icon, DesktopCard card, Action<string> open)
    {
        bool stickyNote = card.Body != null, companion = card.Key == "companion", mini = card.Key == "mini" || companion;
        Text = "PlanMyWeek · " + (stickyNote ? "Sticky note" : companion ? "Weekly companion" : mini ? "Mini planner" : card.Heading);
        Icon = icon;
        TopMost = true;
        AutoScaleMode = AutoScaleMode.Dpi;
        Font = new Font("Segoe UI", 11);
        MinimumSize = new Size(280, 190);
        Size = stickyNote ? new Size(320, 250) : new Size(375, mini ? 515 : 375);
        Padding = new Padding(12, 0, 12, 12);
        BackColor = entries.BackColor = note.BackColor = ColorTranslator.FromHtml(card.Colour ?? "#f5f4fc");
        ForeColor = entries.ForeColor = note.ForeColor = Color.FromArgb(40, 32, 64);
        var tools = new TableLayoutPanel { Dock = DockStyle.Bottom, Height = 46, ColumnCount = mini ? 4 : 2, RowCount = 1 };
        void Tool(string label, string target, float weight)
        {
            tools.ColumnStyles.Add(new(SizeType.Percent, weight));
            var b = new Button { Text = label, Dock = DockStyle.Fill, BackColor = SystemColors.Control, ForeColor = SystemColors.ControlText };
            b.Click += (_, _) => open(target);
            tools.Controls.Add(b);
        }
        if (mini) Tool("‹ Week", "prevWeek", 23);
        Tool(stickyNote ? "Open note" : "Today", card.Target, mini ? 23 : 50);
        if (mini) Tool("Week ›", "nextWeek", 23);
        Tool("Quick add", "quickAdd", mini ? 31 : 50);
        Controls.AddRange([stickyNote ? note : entries, tools, title]);
        if (companion)
        {
            MinimumSize = new Size(330,245);
            var tabs = new TableLayoutPanel { Dock=DockStyle.Top, Height=40, ColumnCount=3, RowCount=1 };
            RadioButton Tab(string name, bool selected)
            {
                var b=new RadioButton { Text=name, Appearance=Appearance.Button, Checked=selected,
                    Dock=DockStyle.Fill, TextAlign=ContentAlignment.MiddleCenter, ForeColor=SystemColors.ControlText,
                    BackColor=SystemColors.Control, UseVisualStyleBackColor=true };
                tabs.ColumnStyles.Add(new(SizeType.Percent,36));
                tabs.Controls.Add(b);
                return b;
            }
            var week = Tab("Schedule",true);
            var lists = Tab("Lists",false);
            tabs.ColumnStyles.Add(new(SizeType.Percent,28));
            var pin = new CheckBox { Text="Pinned", AccessibleName="Stay on top", Dock=DockStyle.Fill, Checked=true };
            tabs.Controls.Add(pin);
            pin.CheckedChanged += (_,_) => TopMost=pin.Checked;
            lists.CheckedChanged += (_,_) => {
                showLists=lists.Checked;
                if(current!=null) Populate(current);
                if(entries.Items.Count>0) entries.TopIndex=0;
            };
            Controls.Add(tabs);
            Controls.SetChildIndex(tabs,1);
            title.Font = new Font(Font,FontStyle.Bold);
            entries.AccessibleName="Weekly companion entries";
        }
        void OpenSelection() { if (entries.SelectedItem is DesktopLine row) open(row.Target); }
        entries.DoubleClick += (_, _) => OpenSelection();
        entries.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) OpenSelection(); };
    }

    public void Populate(DesktopCard card)
    {
        current = card;
        title.Text = card.Heading;
        if(card.Key=="companion")
        {
            bool dark=card.Colour=="#25232f";
            BackColor=entries.BackColor=dark?Color.FromArgb(37,35,47):Color.FromArgb(251,250,255);
            ForeColor=entries.ForeColor=dark?Color.WhiteSmoke:Color.FromArgb(38,36,52);
            title.ForeColor=dark?Color.FromArgb(195,180,255):Color.FromArgb(82,62,168);
        }
        if (card.Body != null)
        {
            if (note.Text != card.Body) note.Text = card.Body;
            return;
        }
        int first = entries.TopIndex;
        var selected = entries.SelectedItem;
        entries.BeginUpdate();
        entries.Items.Clear();
        var rows=showLists?card.WeeklyRows:card.Rows;
        if (rows is { Length: > 0 }) entries.Items.AddRange(rows);
        else entries.Items.Add("Nothing planned");
        if (selected != null) entries.SelectedItem = selected;
        if (first >= 0 && first < entries.Items.Count) entries.TopIndex = first;
        entries.EndUpdate();
    }
}
