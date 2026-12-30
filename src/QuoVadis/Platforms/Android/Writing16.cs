using Diary.Core;
using System.Text.Json;

namespace QuoVadis;

public sealed partial class DiaryPage
{
    private static async Task<string> WritingRequest16(JsonElement command)
    {
        try
        {
            var action = command.GetProperty("action").GetString();
            if (action == "worksheet")
            {
                var bytes = WritingFiles16.Worksheet(command);
                using var file = await MainThread.InvokeOnMainThreadAsync(() =>
                    Current.PickDocumentAsync(true, false, "PlanMyWeek-handwriting.pdf", "application/pdf"));
                if (file == null) return WritingFiles16.Cancelled;
                await Task.Run(() => WriteDocument(file, bytes));
                return WritingFiles16.Saved;
            }
            if (action is not ("font" or "image")) return WritingFiles16.Invalid;
            bool font = action == "font";
            using var source = await MainThread.InvokeOnMainThreadAsync(() =>
                Current.PickDocumentAsync(false, false, mime: font ? "font/*" : "image/*"));
            if (source == null) return WritingFiles16.Cancelled;
            return await Task.Run(() => WritingFiles16.Open(ReadFile(source,
                font ? WritingFiles16.MaxFont : WritingFiles16.MaxImage), font));
        }
        catch (OperationCanceledException) { return WritingFiles16.Cancelled; }
        catch (InvalidDataException) { return WritingFiles16.Invalid; }
        catch (Exception) { return Failed("The selected file could not be opened or saved. Try another folder."); }
    }
}
