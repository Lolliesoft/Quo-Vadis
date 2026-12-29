using System.Text.Json;

namespace PlanMyWeek.Windows;

// One always-on-top view of the displayed week's lists. Mutations always
// use the existing editor to honour locks, archived pages and undo.
internal sealed class ScratchWindow : Form
{
    readonly Label heading = new() { Dock = DockStyle.Top, Height = 42, TextAlign = ContentAlignment.MiddleCenter };
    readonly ListBox rows = new() { Dock = DockStyle.Fill, BorderStyle = BorderStyle.None, IntegralHeight = false, HorizontalScrollbar = true };
    // Matches the order of the lists from desktop10.js pinData.
    static readonly (string Name, string Action)[] sections =
        [("To do", "newTask"), ("Notes", "newNote"), ("Phone", "newPhone"), ("Email", "newEmail")];
    readonly Button[] tabs = sections.Select(section => new Button { Text = section.Name,
        Dock = DockStyle.Fill, ForeColor = SystemColors.ControlText }).ToArray();
    List<Item>[] lists = sections.Select(_ => new List<Item>()).ToArray();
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
        MinimumSize = new Size(270, 226);
        TopMost = true;
        Font = new Font("Segoe UI", 11);
        Padding = new Padding(10, 0, 10, 10);
        var tools = new TableLayoutPanel { Dock = DockStyle.Bottom, Height = 84, ColumnCount = 3, RowCount = 2 };
        for (int i = 0; i < 3; i++) tools.ColumnStyles.Add(new(SizeType.Percent, 33.33f));
        for (int i = 0; i < 2; i++) tools.RowStyles.Add(new(SizeType.Percent, 50));
        for (int i = 0; i < tabs.Length; i++)
        {
            int index = i;
            tabs[i].Click += (_, _) => SelectList(index);
            tools.Controls.Add(tabs[i], i % 2, i / 2);
        }
        var add = new Button { Text = "+ Add", Dock = DockStyle.Fill, ForeColor = SystemColors.ControlText };
        tools.Controls.Add(add, 2, 0);
        tools.SetRowSpan(add, 2);
        Controls.AddRange([rows, tools, heading]);
        add.Click += (_, _) => navigate(sections[tab].Action);
        void Edit() { if (rows.SelectedItem is Item item) navigate(item.Action); }
        rows.DoubleClick += (_, _) => Edit();
        rows.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) Edit(); };
    }

    void SelectList(int index)
    {
        int first = tab == index ? rows.TopIndex : 0;
        tab = index;
        rows.BeginUpdate();
        rows.Items.Clear();
        rows.Items.AddRange(lists[tab].ToArray());
        if (rows.Items.Count > first && first >= 0) rows.TopIndex = first;
        rows.EndUpdate();
        for (int i = 0; i < tabs.Length; i++) tabs[i].Enabled = tab != i && i < lists.Length;
    }

    public void UpdateList(JsonElement c)
    {
        heading.Text = c.GetProperty("caption").GetString();
        BackColor = rows.BackColor = ColorTranslator.FromHtml(c.GetProperty("paper").GetString()!);
        ForeColor = rows.ForeColor = ColorTranslator.FromHtml(c.GetProperty("ink").GetString()!);
        lists = c.GetProperty("lists").EnumerateArray().Select(group => group.EnumerateArray().Select(entry =>
            new Item(entry.GetProperty("label").GetString()!, entry.GetProperty("target").GetString()!)).ToList()).ToArray();
        int selected = c.TryGetProperty("tab", out var index) ? index.GetInt32() : tab;
        SelectList(selected >= 0 && selected < lists.Length && selected < tabs.Length ? selected : 0);
    }
}
