// Quick self-test for the compiler. Run from the backend folder:  node test_compiler.js
const { runCode, getInstalledCompilers } = require('./src/modules/submission/judge/universalCompiler');
(async () => {
  console.log(getInstalledCompilers());
  const tests = {
    c: '#include <stdio.h>\nint main(){int a,b;scanf("%d %d",&a,&b);printf("sum=%d\\n",a+b);return 0;}',
    cpp: '#include <iostream>\nusing namespace std;int main(){string n;int a;cin>>n>>a;cout<<"hi "<<n<<" "<<a*2<<endl;}',
    java: 'import java.util.*;\npublic class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);String n=s.next();int a=s.nextInt();System.out.println("hi "+n+" "+(a*2));}}',
    python: 'n=input()\na=int(input())\nprint("hi",n,a*2)',
    javascript: 'const lines=require("fs").readFileSync(0,"utf8").split("\\n");console.log("hi",lines[0],Number(lines[1])*2);',
  };
  const inputs = { c: '3 4\n', cpp: 'Mitesh 21\n', java: 'Mitesh 21\n', python: 'Mitesh\n21\n', javascript: 'Mitesh\n21\n' };
  for (const k of Object.keys(tests)) console.log(k, JSON.stringify(await runCode(k, tests[k], inputs[k])));
  console.log('compile err', JSON.stringify(await runCode('c', 'int main(){ x }', '')).slice(0,200));
  console.log('infinite', JSON.stringify(await runCode('python', 'while True: pass', '')));
  console.log('runtime err', JSON.stringify(await runCode('python', '1/0', '')).slice(0,200));
  console.log('no input waiting', JSON.stringify(await runCode('python', 'input()', '')).slice(0,200));
  console.log('go (not installed -> online fallback)', JSON.stringify(await runCode('go', 'package main\nfunc main(){}', '')).slice(0,300));
})();
