using System.Text.Json;

namespace PlanMyWeek.Windows;

// One always-on-top view of the displayed week's lists. Mutations always
// use the existing editor to honour locks, archived pages and undo.
internal sealed class ScratchWindow : Form
{
    readonly Label heading = new() { Dock = DockStyle.Top, Height = 42, TextAlign = ContentAlignment.MiddleCenter };
    readonly ListBox rows = new() { Dock = DockStyle.Fill, BorderStyle = BorderStyle.None, IntegralHeight = false, HorizontalScrollbar = true };
    readonly Button tasks = new() { Text = "To do", Dock = DockStyle.Fill };
    readonly Button notes = new() { Text = "Notes", Dock = DockStyle.Fill };
    readonly Button add = new() { Text = "+ Add", Dock = DockStyle.Fill };
    List<Item>[] lists = [[], []];
    int tab;
    sealed record Item(string Label, string Action)
    {
        public override string ToString() => Label;
    }

    public ScratchWindow(Icon? icon, Action<string> navigate)
    {
        Text = "PlanMyWeek · Pinned lists";
        Icon = icon;
        Size = new Size(330, 360);
        MinimumSize = new Size(270, 190);
        TopMost = true;
        Font = new Font("Segoe UI", 11);
        Padding = new Padding(10, 0, 10, 10);
        var tools = new TableLayoutPanel { Dock = DockStyle.Bottom, Height = 48, ColumnCount = 3, RowCount = 1 };
        for (int i = 0; i < 3; i++) tools.ColumnStyles.Add(new(SizeType.Percent, 33.33f));
        tools.Controls.AddRange([tasks, notes, add]);
        Controls.AddRange([rows, tools, heading]);
        tasks.Click += (_, _) => SelectList(0);
        notes.Click += (_, _) => SelectList(1);
        add.Click += (_, _) => navigate(tab == 0 ? "newTask" : "newNote");
        void Edit() { if (rows.SelectedItem is Item item) navigate(item.Action); }
        rows.DoubleClick += (_, _) => Edit();
        rows.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) Edit(); };
    }

    void SelectList(int index)
    {
        tab = index;
        int first = rows.TopIndex;
        rows.BeginUpdate();
        rows.Items.Clear();
        rows.Items.AddRange(lists[tab].ToArray());
        if (rows.Items.Count > first && first >= 0) rows.TopIndex = first;
        rows.EndUpdate();
        tasks.Enabled = tab != 0;
        notes.Enabled = tab != 1;
    }

    public void UpdateList(JsonElement c)
    {
        heading.Text = c.GetProperty("caption").GetString();
        BackColor = rows.BackColor = ColorTranslator.FromHtml(c.GetProperty("paper").GetString()!);
        ForeColor = rows.ForeColor = ColorTranslator.FromHtml(c.GetProperty("ink").GetString()!);
        foreach (Button button in new[] { tasks, notes, add }) button.ForeColor = SystemColors.ControlText;
        lists = c.GetProperty("lists").EnumerateArray().Select(group => group.EnumerateArray().Select(entry =>
            new Item(entry.GetProperty("label").GetString()!, entry.GetProperty("target").GetString()!)).ToList()).ToArray();
        SelectList(c.TryGetProperty("tab", out var index) && index.GetInt32() is 0 or 1 ? index.GetInt32() : tab);
    }
}
