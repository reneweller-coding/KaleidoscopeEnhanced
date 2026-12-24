// The extra content in the installer: which archives are missing, their download, and what earlier editions left behind.
// (24.12.2026; before, every update fetched every ticked pack again, two gigabytes of them, and the models of earlier
// editions stayed for good.)
//
// Included by installer.iss in [Code], and by Tools/test_installer_content.py in a small setup, to try it.  Needs RelUrl,
// the messages Content* and PackFailed, the tasks "pack" + group, and in [Files] installer-packs.iss and
// content-list.txt (dontcopy); both are written by Tools/make_content_list.py, which says how the list reads.  The setup
// tool goes by the same list and the same rules (Source/ContentPacks.cpp).
type
  TArchive = record
    Name, Tag, Group, Folder, Hash: String;
    Bytes: Int64;
    Missing: Integer;     // files that are not here or not as long as they have to be; 0: nothing to fetch
  end;
var
  DownloadPage: TDownloadWizardPage;
  ContentLines: TArrayOfString;      // the list
  Archives: array of TArchive;

// Cuts the next field off a line: what stands before the bar.
function NextField(var Rest: String): String;
var
  Bar: Integer;
begin
  Bar := Pos('|', Rest);
  if Bar = 0 then
    Bar := Length(Rest) + 1;
  Result := Copy(Rest, 1, Bar - 1);
  Delete(Rest, 1, Bar);
end;

// Reads the list, and looks what is missing of every archive.
procedure LookForContent;
var
  I, N: Integer;
  Rest: String;
  Want, Have: Int64;
begin
  if GetArrayLength(ContentLines) = 0 then begin
    ExtractTemporaryFile('content-list.txt');
    if not LoadStringsFromFile(ExpandConstant('{tmp}\content-list.txt'), ContentLines) then
      RaiseException('content-list.txt');
  end;
  N := 0;
  SetArrayLength(Archives, 0);
  for I := 0 to GetArrayLength(ContentLines) - 1 do begin
    Rest := ContentLines[I];
    if Rest = '' then
      Continue;
    if (Rest[1] = '#') or (Rest[1] = '-') then
      Continue;
    if Rest[1] = '=' then begin
      Delete(Rest, 1, 1);
      N := N + 1;
      SetArrayLength(Archives, N);
      Archives[N - 1].Bytes := StrToInt64(NextField(Rest));
      Archives[N - 1].Hash := NextField(Rest);
      Archives[N - 1].Group := NextField(Rest);
      Archives[N - 1].Tag := NextField(Rest);
      Archives[N - 1].Folder := NextField(Rest);
      Archives[N - 1].Name := Rest;
      Archives[N - 1].Missing := 0;
    end else begin
      Want := StrToInt64(NextField(Rest));
      StringChangeEx(Rest, '/', '\', True);
      if not FileSize64(ExpandConstant('{app}\') + Archives[N - 1].Folder + '\' + Rest, Have)
         or ((Want > 0) and (Have <> Want)) then
        Archives[N - 1].Missing := Archives[N - 1].Missing + 1;
    end;
  end;
end;

// Whether an archive is ticked and something is missing of it.
function ToFetch(I: Integer): Boolean;
begin
  Result := (Archives[I].Missing > 0) and WizardIsTaskSelected('pack' + Archives[I].Group);
end;

// Guards the [Files] lines: there is something to unpack only if the archive was fetched whole.  (The download page
// gives a file its name when it is complete and its hash is right.)
function PackArrived(Name: String): Boolean;
begin
  Result := FileExists(ExpandConstant('{tmp}\') + Name);
end;

// The files of earlier editions that nothing needs any more: here, as long as we delivered them, of a group that is
// ticked.  Remove = False only counts them.  With True they go -- except those of a group something is still missing of,
// and those a preset names: a preset of the user's own may.
procedure OldFiles(Remove: Boolean; var Count: Integer; var Bytes: Int64);
var
  I, K: Integer;
  Rest, Group, Path, Name, Presets: String;
  Size, Have: Int64;
  Text: AnsiString;
  Found: TFindRec;
  Whole: Boolean;
begin
  Count := 0;
  Bytes := 0;
  Presets := '';
  for I := 0 to GetArrayLength(ContentLines) - 1 do begin
    Rest := ContentLines[I];
    if Rest = '' then
      Continue;
    if Rest[1] <> '-' then
      Continue;
    Delete(Rest, 1, 1);
    Size := StrToInt64(NextField(Rest));
    Group := NextField(Rest);
    StringChangeEx(Rest, '/', '\', True);
    Path := ExpandConstant('{app}\') + Rest;
    if not WizardIsTaskSelected('pack' + Group) or not FileSize64(Path, Have) or (Have <> Size) then
      Continue;
    if Remove then begin
      Whole := True;
      for K := 0 to GetArrayLength(Archives) - 1 do
        if (Archives[K].Group = Group) and (Archives[K].Missing > 0) then
          Whole := False;
      if not Whole then
        Continue;
      if (Presets = '') and FindFirst(ExpandConstant('{app}\Presets\*.xml'), Found) then
        try
          repeat
            if LoadStringFromFile(ExpandConstant('{app}\Presets\') + Found.Name, Text) then
              Presets := Presets + Lowercase(String(Text));
          until not FindNext(Found);
        finally
          FindClose(Found);
        end;
      // With what stands before the name: Squid.glb is the end of DeepSquid.glb, too.
      Name := Lowercase(ExtractFileName(Path));
      if (Pos('\' + Name, Presets) > 0) or (Pos('/' + Name, Presets) > 0) then begin
        Log('Kept, a preset names it: ' + Path);
        Continue;
      end;
      if not DeleteFile(Path) then
        Continue;
      Log('No longer needed, removed: ' + Path);
    end;
    Count := Count + 1;
    Bytes := Bytes + Size;
  end;
end;

// After the installation: look again, then remove.
procedure RemoveOldContent;
var
  Count: Integer;
  Bytes: Int64;
begin
  LookForContent;
  OldFiles(True, Count, Bytes);
  Log(Format('Extra content: %d files of earlier editions removed, %d MB', [Count, Bytes div 1048576]));
end;

procedure InitializeContent;
begin
  DownloadPage := CreateDownloadPage(SetupMessage(msgWizardPreparing), SetupMessage(msgPreparingDesc), nil);
  DownloadPage.ShowBaseNameInsteadOfUrl := True;
end;

// What the last page before the installation says about it: how much there is to fetch, and what will go.
// (No line here may begin with a bracket: Inno Setup takes it for a section.)
function ContentMemo(Space, NewLine: String): String;
var
  I, Fetch, Ticked, Count: Integer;
  Bytes: Int64;
begin
  Result := '';
  LookForContent;
  Fetch := 0;
  Ticked := 0;
  Bytes := 0;
  for I := 0 to GetArrayLength(Archives) - 1 do begin
    if WizardIsTaskSelected('pack' + Archives[I].Group) then
      Ticked := Ticked + 1;
    if ToFetch(I) then begin
      Fetch := Fetch + 1;
      Bytes := Bytes + Archives[I].Bytes;
    end;
  end;
  if Ticked = 0 then
    Exit;
  Result := CustomMessage('ContentTitle') + NewLine + Space;
  if Fetch = 0 then
    Result := Result + CustomMessage('ContentAll')
  else
    Result := Result + FmtMessage(CustomMessage('ContentSome'), [
      IntToStr(Fetch), IntToStr(Ticked), IntToStr((Bytes + 1048575) div 1048576)]);
  OldFiles(False, Count, Bytes);
  if Count > 0 then
    Result := Result + NewLine + Space
              + FmtMessage(CustomMessage('ContentOld'), [IntToStr(Count), IntToStr(Bytes div 1048576)]);
end;

// Fetches what is missing, on leaving the last page, before anything is written.  A failure must not cost the program:
// it is complete and useful without the packs, it skips the scenes whose model is not there and takes a computed texture
// for a photo.  So the wizard says what went wrong and installs the rest, with the packs that did arrive.
procedure FetchContent;
var
  I, Fetch: Integer;
begin
  LookForContent;
  Fetch := 0;
  DownloadPage.Clear;
  for I := 0 to GetArrayLength(Archives) - 1 do
    if ToFetch(I) then begin
      Log(Format('To fetch: %s, %d files missing', [Archives[I].Name, Archives[I].Missing]));
      DownloadPage.Add('{#RelUrl}/' + Archives[I].Tag + '/' + Archives[I].Name, Archives[I].Name, Archives[I].Hash);
      Fetch := Fetch + 1;
    end;
  if Fetch = 0 then
    Exit;
  DownloadPage.Show;
  try
    try
      DownloadPage.Download;
    except
      SuppressibleMsgBox(FmtMessage(CustomMessage('PackFailed'), [GetExceptionMessage]), mbError, MB_OK, IDOK);
    end;
  finally
    DownloadPage.Hide;
  end;
end;
