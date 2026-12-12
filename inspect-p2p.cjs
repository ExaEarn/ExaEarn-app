const fs=require("fs");
const b=fs.readFileSync(".\\backend\\api-gateway\\app\\Services\\P2PService.php");
console.log("length",b.length,"head",b.slice(0,40).toString("hex"));
const s=b.toString("utf8");
console.log(s.slice(0,500));
console.log("class",s.indexOf("class P2PService"));
