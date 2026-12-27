using System.Drawing.Imaging;
using System.Text.Json;
using Diary.Core;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    async Task<string> Document(string op, JsonElement c)
    {
        if (test) throw new OperationCanceledException();
        if (op == "android8" && ActionOf(c) == "open")
        {
            const string prefix = "data:application/pdf;base64,";
            string value = c.GetProperty("data").GetString() ?? "";
            if (!value.StartsWith(prefix, StringComparison.Ordinal) || value.Length > 5600000) throw new InvalidDataException();
            var pdf = Convert.FromBase64String(value[prefix.Length..]);
            if (!pdf.AsSpan().StartsWith("%PDF-"u8)) throw new InvalidDataException();
            await SaveFile("Attachment.pdf", "PDF|*.pdf", pdf);
        }
        else if (op == "backup")
        {
            await SaveFile($"PlanMyWeek-{DateTime.Today:yyyy-MM-dd}.json", "Unencrypted diary backup|*.json", store.ExportBackup());
        }
        else if (op == "calendarExport")
        {
            int year = c.GetProperty("year").GetInt32();
            await SaveFile($"PlanMyWeek-{year}.ics", "Calendar|*.ics", store.ExportAppointments(year));
        }
        else if (op == "restore")
        {
            using var dialog = new OpenFileDialog { Filter = "PlanMyWeek backup|*.json" };
            if (dialog.ShowDialog(this) != DialogResult.OK) throw new OperationCanceledException();
            var data = await ReadLimited(dialog.FileName, 64 * 1024 * 1024);
            var review = store.CompareBackup(data);
            if (DiaryStore.ContainsPrivateData(data) && !await Verify()) return Fail("Unlock with Windows Hello to restore protected writing.");
            var answer = MessageBox.Show(this, $"{review.Total} entries, {review.NewEntries} new, {review.Conflicts} conflicts.\n" +
                $"{review.NewPages} new pages.\n\nYes — Merge missing items and keep this PC’s existing entries.\nNo — Review replacement.\nCancel — Leave this diary unchanged.",
                "Compare backup", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button3);
            if (answer == DialogResult.Yes) store.MergeBackup(data, review);
            else if (answer == DialogResult.No &&
                MessageBox.Show(this, "Replace all entries, writing and diary preferences on this PC with this file?",
                    "Replace entire diary?", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                store.RestoreBackup(data);
            else throw new OperationCanceledException();
        }
        else
        {
            bool photo = op == "photo";
            using var dialog = new OpenFileDialog { Filter = photo ? "Photos|*.jpg;*.jpeg;*.png" : "PDF|*.pdf" };
            if (dialog.ShowDialog(this) != DialogResult.OK) return """{"ok":true,"cancelled":true}""";
            byte[] bytes = await ReadLimited(dialog.FileName, photo ? 16 * 1024 * 1024 : 4 * 1024 * 1024);
            if (!photo)
            {
                if (!bytes.AsSpan().StartsWith("%PDF-"u8)) return Fail("Select a PDF file.");
                return JsonSerializer.Serialize(new { ok = true, name = Path.GetFileName(dialog.FileName), data = "data:application/pdf;base64," + Convert.ToBase64String(bytes) });
            }
            using var stream = new MemoryStream(bytes);
            using var image = Image.FromStream(stream);
            double scale = Math.Min(1, 1600.0 / Math.Max(image.Width, image.Height));
            using var reduced = new Bitmap(image, Math.Max(1, (int)(image.Width * scale)), Math.Max(1, (int)(image.Height * scale)));
            using var output = new MemoryStream();
            reduced.Save(output, ImageFormat.Jpeg);
            return JsonSerializer.Serialize(new { ok = true, photo = "data:image/jpeg;base64," + Convert.ToBase64String(output.ToArray()) });
        }
        return Ok;
    }

    static async Task<byte[]> ReadLimited(string path, int max)
    {
        await using var input = File.OpenRead(path);
        if (input.Length > max) throw new InvalidDataException();
        byte[] bytes = new byte[input.Length];
        await input.ReadExactlyAsync(bytes);
        return bytes;
    }

    async Task SaveFile(string name, string filter, byte[] data)
    {
        using var picker = new SaveFileDialog { FileName = name, Filter = filter, OverwritePrompt = true };
        if (picker.ShowDialog(this) != DialogResult.OK) throw new OperationCanceledException();
        string temp = Path.Combine(Path.GetDirectoryName(picker.FileName)!, Guid.NewGuid() + ".tmp");
        try
        {
            await File.WriteAllBytesAsync(temp, data);
            File.Move(temp, picker.FileName, true);
        }
        finally { File.Delete(temp); }
    }
}
