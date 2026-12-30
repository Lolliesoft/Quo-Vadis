using Diary.Core;
using System.Text.Json;

namespace PlanMyWeek.Windows;

internal sealed partial class PlannerWindow
{
    private async Task<string> WritingRequest16(JsonElement command)
    {
        try
        {
            if (locked) return Fail("Unlock your diary to continue.");
            string action = ActionOf(command);
            if (action == "worksheet")
            {
                await SaveFile("PlanMyWeek-handwriting.pdf", "PDF worksheet|*.pdf", WritingFiles16.Worksheet(command));
                return WritingFiles16.Saved;
            }
            if (action is not ("font" or "image")) return WritingFiles16.Invalid;
            bool font = action == "font";
            using var picker = new OpenFileDialog {
                Title = font ? "Choose a personal font" : "Choose a handwriting worksheet",
                Filter = font ? "TrueType and OpenType fonts|*.ttf;*.otf" : "Worksheet photos|*.png;*.jpg;*.jpeg;*.webp"
            };
            if (picker.ShowDialog(this) != DialogResult.OK || locked) return WritingFiles16.Cancelled;
            var data = await ReadLimited(picker.FileName, font ? WritingFiles16.MaxFont : WritingFiles16.MaxImage);
            return locked ? WritingFiles16.Cancelled : WritingFiles16.Open(data, font);
        }
        catch (OperationCanceledException) { return WritingFiles16.Cancelled; }
        catch (InvalidDataException) { return WritingFiles16.Invalid; }
    }
}
