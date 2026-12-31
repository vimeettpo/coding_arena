import { useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  Box,
  Paper,
  Typography,
  Stack,
  IconButton,
  Button,
  Tooltip,
  Chip,
} from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import StopRoundedIcon from '@mui/icons-material/StopRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import TextDecreaseRoundedIcon from '@mui/icons-material/TextDecreaseRounded';
import TextIncreaseRoundedIcon from '@mui/icons-material/TextIncreaseRounded';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { toggleTheme, setFontSize } from '@/features/editor/editorSlice';
import { defineMonacoThemes } from '@/features/problems/monacoConfig';
import { useInteractiveCompiler } from './useInteractiveCompiler';
import RuntimeConsolePanel from './RuntimeConsolePanel';

const COMPILER_LANGUAGES = [
  {
    id: 'c',
    name: 'C',
    filename: 'main.c',
    monacoLang: 'c',
    badge: 'C',
    color: '#00599C',
    defaultCode: `// Online C Compiler to run C program online
#include <stdio.h>

int main() {
    // Write C code here
    printf("Start small. Ship something.\\n");

    return 0;
}`,
  },
  {
    id: 'cpp',
    name: 'C++',
    filename: 'main.cpp',
    monacoLang: 'cpp',
    badge: 'C++',
    color: '#00599C',
    defaultCode: `// Online C++ Compiler to run C++ program online
#include <iostream>
using namespace std;

int main() {
    // Write C++ code here
    cout << "Start small. Ship something." << endl;

    return 0;
}`,
  },
  {
    id: 'java',
    name: 'Java',
    filename: 'Main.java',
    monacoLang: 'java',
    badge: 'JAVA',
    color: '#ED8B00',
    defaultCode: `// Online Java Compiler to run Java program online
public class Main {
    public static void main(String[] args) {
        // Write Java code here
        System.out.println("Start small. Ship something.");
    }
}`,
  },
  {
    id: 'python',
    name: 'Python',
    filename: 'main.py',
    monacoLang: 'python',
    badge: 'PY',
    color: '#3776AB',
    defaultCode: `# Online Python Compiler to run Python program online
# Write Python code here
print("Start small. Ship something.")
`,
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    filename: 'script.js',
    monacoLang: 'javascript',
    badge: 'JS',
    color: '#F7DF1E',
    defaultCode: `// Online JavaScript Compiler to run JS program online
// Write JavaScript code here
console.log("Start small. Ship something.");
`,
  },
  {
    id: 'go',
    name: 'Go',
    filename: 'main.go',
    monacoLang: 'go',
    badge: 'GO',
    color: '#00ADD8',
    defaultCode: `// Online Go Compiler to run Go program online
package main
import "fmt"

func main() {
    // Write Go code here
    fmt.Println("Start small. Ship something.")
}`,
  },
  {
    id: 'rust',
    name: 'Rust',
    filename: 'main.rs',
    monacoLang: 'rust',
    badge: 'RS',
    color: '#CE412B',
    defaultCode: `// Online Rust Compiler to run Rust program online
fn main() {
    // Write Rust code here
    println!("Start small. Ship something.");
}`,
  },
];

const OnlineCompilerPage = () => {
  const dispatch = useAppDispatch();
  const { monacoTheme, fontSize } = useAppSelector((s) => s.editor);
  const isDark = monacoTheme === 'ca-dark';

  const [selectedLang, setSelectedLang] = useState(COMPILER_LANGUAGES[0]); // default C
  const [code, setCode] = useState(COMPILER_LANGUAGES[0].defaultCode);

  const compiler = useInteractiveCompiler();

  const handleLanguageSelect = (langObj) => {
    if (compiler.isRunning) {
      compiler.stopRun();
    }
    setSelectedLang(langObj);
    setCode(langObj.defaultCode);
    compiler.resetConsole();
  };

  const handleRun = () => {
    compiler.startStreamRun({
      language: selectedLang.id,
      code,
      startingMessage: `Preparing ${selectedLang.name} runtime…`,
    });
  };

  return (
    <Box sx={{ height: 'calc(100vh - 96px)', display: 'flex', gap: 2, p: 0.5 }}>
      {/* Left Icon Sidebar for Language Selection */}
      <Paper
        elevation={0}
        sx={{
          width: 68,
          borderRadius: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          py: 2,
          gap: 1.5,
          bgcolor: '#FFFFFF',
          border: '1px solid #E2E8F0',
        }}
      >
        {COMPILER_LANGUAGES.map((lang) => {
          const isSelected = selectedLang.id === lang.id;
          return (
            <Tooltip key={lang.id} title={`${lang.name} Compiler`} placement="right" arrow>
              <Box
                onClick={() => handleLanguageSelect(lang)}
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.8125rem',
                  fontFamily: "'JetBrains Mono', monospace",
                  bgcolor: isSelected ? 'rgba(245, 158, 11, 0.15)' : '#F8FAFC',
                  color: isSelected ? '#D97706' : '#64748B',
                  border: isSelected ? '1.5px solid #F59E0B' : '1px solid #E2E8F0',
                  boxShadow: isSelected ? '0 2px 6px rgba(245, 158, 11, 0.2)' : 'none',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? 'rgba(245, 158, 11, 0.2)' : '#F1F5F9',
                    color: isSelected ? '#D97706' : '#0F172A',
                    borderColor: isSelected ? '#F59E0B' : '#CBD5E1',
                  },
                }}
              >
                {lang.badge}
              </Box>
            </Tooltip>
          );
        })}
      </Paper>

      {/* Main Container: Editor (Left) & Unified Runtime Console (Right) */}
      <Box sx={{ flex: 1, display: 'flex', gap: 2, minWidth: 0 }}>
        {/* Editor Panel */}
        <Paper
          elevation={0}
          sx={{
            flex: 1,
            borderRadius: 3,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            bgcolor: '#FFFFFF',
            border: '1px solid #E2E8F0',
          }}
        >
          {/* Header Bar */}
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2, py: 1.2, borderBottom: '1px solid #E2E8F0', bgcolor: '#FAFAFA' }}
          >
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Chip
                label={selectedLang.filename}
                size="small"
                sx={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  borderRadius: 1.5,
                  bgcolor: '#FFFFFF',
                  color: '#0F172A',
                  border: '1px solid #E2E8F0',
                }}
              />
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500 }}>
                {selectedLang.name} Online Compiler
              </Typography>
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center">
              <Tooltip title="Decrease font size">
                <IconButton size="small" onClick={() => dispatch(setFontSize(Math.max(11, fontSize - 1)))} sx={{ color: '#64748B' }}>
                  <TextDecreaseRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Increase font size">
                <IconButton size="small" onClick={() => dispatch(setFontSize(Math.min(22, fontSize + 1)))} sx={{ color: '#64748B' }}>
                  <TextIncreaseRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Toggle theme">
                <IconButton size="small" onClick={() => dispatch(toggleTheme())} sx={{ color: '#64748B' }}>
                  {isDark ? (
                    <DarkModeRoundedIcon fontSize="small" />
                  ) : (
                    <LightModeRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
              {compiler.isRunning ? (
                <Button
                  variant="contained"
                  color="error"
                  startIcon={<StopRoundedIcon />}
                  onClick={compiler.stopRun}
                  sx={{
                    px: 2.5,
                    fontWeight: 700,
                    textTransform: 'none',
                  }}
                >
                  Stop
                </Button>
              ) : (
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={<PlayArrowRoundedIcon />}
                  onClick={handleRun}
                  sx={{
                    px: 3,
                    fontWeight: 700,
                    textTransform: 'none',
                    boxShadow: '0 2px 8px rgba(245, 158, 11, 0.25)',
                  }}
                >
                  Run
                </Button>
              )}
            </Stack>
          </Stack>

          {/* Monaco Editor */}
          <Box sx={{ flex: 1, minHeight: 0 }}>
            <Editor
              height="100%"
              language={selectedLang.monacoLang}
              theme={monacoTheme}
              value={code}
              onChange={(val) => setCode(val ?? '')}
              beforeMount={defineMonacoThemes}
              options={{
                fontSize,
                minimap: { enabled: false },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                fontFamily: "'JetBrains Mono', monospace",
                padding: { top: 16 },
              }}
            />
          </Box>
        </Paper>

        {/* Unified Runtime Console Panel (Execution Output + Interactive Input) */}
        <RuntimeConsolePanel
          compiler={compiler}
          isDark={isDark}
          sx={{ width: { xs: '100%', md: '42%' } }}
        />
      </Box>
    </Box>
  );
};

export default OnlineCompilerPage;
