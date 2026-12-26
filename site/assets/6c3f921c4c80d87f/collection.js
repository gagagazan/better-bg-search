import {addPairs, fold, listName, normalizeSyntax, personalField, personalWord} from "./query.js";
import {orders} from "./filters.js";

// List names can contain characters absent from the current game catalog.
// Source modules have the full table. The static build splits it across the
// search and library modules so a fresh ordinary search only pays for its subset.
export const labelPairs = "㑳㑇㘚㘎㠏㟆㠣𫵷㥮㤘㩜㨫㩳㧐㼆𬎆䃮鿎䊷䌶䋙䌺䋻䌾䓣𬜯䝼䞍䡵𫟦䥑鿏䥕𬭯䮄𫠊䯀䯅䰾鲃䱽䲝䲁鳚䲘鳤䴉鹮丟丢佇伫侶侣俁俣俔伣倀伥倆俩倈俫側侧傖伧傯偬傴伛債债僂偻僉佥僑侨僤𫢸僥侥僨偾儂侬儈侩儉俭儐傧儔俦儸㑩儺傩儻傥儼俨兌兑兗兖冪幂凈净刪删剄刭剗刬剮剐剴剀劊刽劌刿劏㓥劚㔉勗勖勣𪟝勩勚勱劢勸劝勻匀匭匦匱匮卹恤卻却厙厍厲厉厴厣叄叁吒咤吢吣咷啕咼呙唄呗唚吣啢唡喎㖞喲哟嗇啬嗊唝嗩唢嗶哔嘆叹嘔呕嘖啧嘜唛嘮唠嘵哓嘸呒嘽啴噁𫫇噚㖊噝咝噥哝噦哕噯嗳噲哙噸吨嚀咛嚌哜嚙啮嚥咽嚦呖嚨咙嚲亸嚳喾嚶嘤囁嗫囂嚣囅冁囈呓囓啮囪囱圇囵垵埯埡垭埨𫭢堖垴塋茔塏垲塒埘塤埙塸𫭟塿𪣻墠𫮃墳坟墶垯墾垦壋垱壎埙壙圹壚垆壟垄壠垅壢坜壪塆壼壸奐奂奩奁奼姹姍姗姪侄娙𫰛婁娄媧娲媯妫媼媪嫋袅嫗妪嫵妩嫻娴嫿婳嬀妫嬃媭嬈娆嬋婵嬌娇嬙嫱嬝袅嬡嫒嬪嫔嬰婴嬸婶孌娈孿孪尷尴屓屃屜屉屢屡屨屦峴岘崍崃崢峥崬岽嵽𫶇嶁嵝嶄崭嶔嵚嶗崂嶠峤嶢峣嶧峄嶨峃嶮崄嶴岙嶸嵘巋岿巘𪩘巰巯幀帧幃帏幗帼幘帻幬帱廂厢廄厩廎庼廝厮廞𫷷廡庑廩廪弳弪彄𫸩彞彝彠彟徠徕徬彷悅悦悞悮悵怅悶闷悽凄惲恽惻恻愨悫愴怆愾忾慇殷慍愠慚惭慟恸慤悫慪怄慫怂慳悭慼戚憐怜憒愦憖慭憚惮憫悯憮怃懃勤懇恳懌怿懍懔懟怼懣懑懨恹戇戆戔戋戧戗戩戬挩捝挾挟捫扪掄抡掗挜揀拣搥捶搵揾搾榨摀捂摑掴摟搂摳抠摶抟摻掺撏挦撐撑撚捻撝㧑撟挢撢掸撣掸撥拨撳揿撻挞撾挝撿捡擄掳擋挡擓㧟擔担擯摈擰拧擱搁擷撷擻擞擼撸攄摅攆撵攏拢攔拦攖撄攙搀攛撺攢攒攣挛攪搅攬揽斂敛斃毙斆敩斕斓晛𬀪暐𬀩暘旸暢畅暱昵曄晔曨昽枒丫梔栀梘枧梜𬂩梲棁棄弃棖枨棡㭎棶梾椏桠楨桢榪杩榲榅榿桤槓杠槖橐槤梿槧椠槨椁樁桩樅枞橈桡橢椭檁檩檉柽檜桧檝楫檟槚檣樯檮梼檳槟檻槛櫍𬃊櫓橹櫛栉櫝椟櫞橼櫟栎櫧槠櫨栌櫪枥櫫橥櫬榇櫱蘖櫳栊櫸榉櫺棂欏椤欒栾欓𣗋欞棂欽钦歎叹歛敛歟欤歿殁殞殒殨㱮殫殚殮殓殯殡殰㱩毆殴毿毵氂牦氈毡氌氇氫氢氬氩氳氲氹凼沍冱況况浹浃浿𬇙涇泾淒凄淥渌淨净淶涞渙涣渢沨渾浑湊凑湋𣲗湞浈溈沩溮浉溳涢滌涤滎荥滯滞滷卤滻浐漊溇漍𬇹漚沤漣涟漬渍漲涨漵溆潁颍潑泼潕𣲘潙沩潤润潯浔潷滗潿涠澆浇澇涝澐沄澗涧澠渑澦滪澩泶澫𬇕澮浍澱淀濁浊濆𣸣濘泞濚溁濜浕濫滥濬浚濰潍濺溅濼泺濾滤瀂澛瀅滢瀇㲿瀉泻瀏浏瀘泸瀝沥瀟潇瀠潆瀦潴瀧泷瀨濑瀲潋灃沣灄滠灕漓灝灏灠漤灤滦灧滟烴烃煒炜煢茕煥焕煬炀煱㶽熅煴熗炝熰𬉼熲颎燀𬊤燁烨燐磷燖𬊈燜焖燦灿燴烩燶㶶燻熏燾焘牋笺牘牍犖荦犢犊犧牺狽狈猙狰猻狲獪狯獫猃獮狝獰狞獱㺍獷犷玀猡琺珐琿珲瑋玮瑒玚瑣琐瑤瑶瑯琅瑲玱璉琏璊𫞩璕𬍤璗𬍡璡琎璦瑷璫珰璵玙璽玺瓅𬍛瓏珑瓔璎瓚瓒瓛𤩽甌瓯甕瓮疇畴痀佝痙痉痾疴瘂痖瘍疡瘓痪瘞瘗瘡疮瘧疟瘮瘆瘲疭瘺瘘瘻瘘癆痨癉瘅癘疠癟瘪癡痴癢痒癤疖癧疬癩癞癬癣癭瘿癰痈癱瘫皚皑皰疱皸皲皺皱盞盏眥眦睍𪾢睜睁睪睾瞘眍瞜䁖瞞瞒瞶瞆瞼睑矓眬矚瞩矯矫硜硁硤硖硨砗硯砚碭砀碸砜磑硙磣碜磧碛磽硗磾䃅礄硚礆硷礐𬒈礡礴礫砾礬矾礱砻禎祯禕祎禡祃禿秃秈籼稈秆稏䅉稟禀穇䅟穠秾穡穑穩稳穭稆窪洼窯窑窵窎窶窭竄窜竅窍竇窦竈灶筧笕筴䇲箋笺箎篪箏筝篋箧篔筼篢𬕂篤笃篩筛篳筚簀箦簆筘簍篓簞箪簣篑簫箫簷檐簹筜簾帘籙箓籛篯籜箨籟籁籩笾籪簖籬篱籮箩籲吁粵粤糝糁糞粪糧粮糲粝糴籴糶粜糹纟糾纠紂纣紃𬘓紆纡紇纥紈纨紉纫紓纾紕纰紖纼紘纮紜纭紝纴紞𬘘紡纺紬䌷紱绂紲绁紵纻紼绋紿绐絀绌絅䌹絎绗絛绦絝绔絨绒絪𬘡絰绖絳绛絹绢絺𫄨綁绑綃绡綄𬘫綆绠綈绨綉绣綌绤綎𬘩綏绥綐䌼綑捆綖𫄧綜综綝𬘭綞缍綡𫟅綣绻綧𬘯綪𬘬綬绶綯绹綰绾綳绷綴缀綸纶綹绺綺绮綽绰緄绲緇缁緓绬緔绱緗缃緘缄緙缂緞缎緡缗緦缌緩缓緱缑緲缈緶缏縈萦縉缙縊缢縋缒縐绉縑缣縕缊縗缞縝缜縞缟縟缛縧绦縭缡縯𬙂縲缧縳䌸縴纤縵缦縶絷縷缕繃绷繅缫繒缯繕缮繡绣繢缋繭茧繮缰繯缳繳缴繶𫄷繸䍁繻𦈡繾缱繿䍀纁𫄸纆𬙊纈缬纊纩纓缨纕𬙋纖纤纘缵纜缆罃䓨罵骂羆罴羋芈羥羟羨羡羶膻翬翚翽翙耬耧耮耢聳耸聵聩聶聂聹聍聽听聾聋脛胫脣唇脹胀腖胨腡脶腫肿膃腽膕腘膚肤膞䏝膢𦝼膩腻膾脍膿脓臍脐臏膑臚胪臠脔臢臜艤舣艫舻芻刍苧苎莖茎莢荚莧苋萇苌萵莴葒荭葤荮葦苇葷荤蒍𫇭蒓莼蒞莅蓀荪蓯苁蓽荜蔄𬜬蔞蒌蔣蒋蔿𫇭蕁荨蕆蒇蕎荞蕒荬蕕莸蕘荛蕢蒉蕪芜蕭萧蕷蓣薀蕰薊蓟薌芗薘荙薟莶薳䓕薴苧薺荠藎荩藭䓖藴蕴藶苈藹蔼藺蔺蘀萚蘄蕲蘊蕴蘚藓蘞蔹蘢茏蘺蓠虆蔂虉𬟁蛺蛱蛻蜕蜆蚬蝀𬟽蝨虱螄蛳螮䗖螻蝼螿螀蟄蛰蟈蝈蟎螨蟣虮蟯蛲蟶蛏蠆虿蠐蛴蠑蝾蠔蚝蠟蜡蠧蠹蠨蟏蠶蚕衊蔑袞衮袴绔裊袅褌裈褘袆褲裤褳裢褸褛襀𫌀襇裥襏袯襖袄襝裣襠裆襤褴襬䙓襯衬襴襕覎觃覘觇覡觋覥觍覦觎覬觊覯觏覲觐覷觑覿觌觶觯訁讠訃讣訌讧訏𬣙訐讦訒讱訕讪訖讫訛讹訝讶訟讼訢䜣訣诀訥讷訩讻訴诉詁诂詆诋詎讵詒诒詔诏詖诐詗诇詘诎詝𬣞詡诩詣诣詪𬣳詫诧詬诟詮诠詵诜詷𫍣詼诙詿诖誄诔誅诛誆诓誑诳誒诶誚诮誣诬誥诰誦诵誨诲誶谇誹诽誾訚諂谄諄谆諉诿諍诤諏诹諑诼諓𬣡諗谂諛谀諝谞諞谝諟𬤊諡谥諢诨諤谔諦谛諫谏諮谘諲𬤇諳谙諴𫍯諶谌諷讽諼谖謁谒謂谓謄誊謅诌謏𫍲謔谑謖谡謗谤謚谥謨谟謫谪謭谫謳讴謹谨謾谩譅䜧譎谲譏讥譓𬤝譖谮譙谯譞𫍽譟噪譸诪譾谫讋詟讌䜩讎雠讒谗讕谰讖谶讜谠讞谳豈岂豶豮貙䝙貟贠貰贳貲赀貳贰貶贬貺贶貽贻賅赅賑赈賒赊賕赇賙赒賚赉賠赔賡赓賧赕賫赍賬账賰䞐賵赗賻赙賾赜贄贽贅赘贇赟贍赡贐赆贓赃贔赑贛赣贜赃赬赪趨趋趲趱踐践踡蜷踰逾蹌跄蹕跸蹣蹒躂跶躉趸躊踌躋跻躑踯躒跞躓踬躕蹰躚跹躡蹑躥蹿躦躜軋轧軏𫐄軑轪軔轫軛轭軝𬨂軤轷軫轸軲轱軹轵軺轺軻轲軾轼較较輄𨐈輅辂輇辁輈辀輊轾輋𪨶輒辄輗𫐐輜辎輞辋輟辍輥辊輦辇輬辌輮𫐓輳辏輶𬨎輾辗轀辒轂毂轅辕轆辘轎轿轔辚轡辔轢轹轤轳辮辫辯辩逕迳遯遁邇迩邐逦郟郏鄆郓鄒邹鄔邬鄖郧鄩𬩽鄲郸鄳𫑡鄴邺鄶郐鄺邝酇酂酈郦醃腌醖酝醞酝醱酦醲𬪩釁衅釃酾釅酽釒钅釓钆釔钇釕钌釗钊釙钋釤钐釧钏釩钒釴𬬩釵钗釷钍釹钕釺钎釿𬬱鈀钯鈁钫鈃钘鈄钭鈇𫓧鈉钠鈍钝鈐钤鈑钣鈒钑鈞钧鈣钙鈥钬鈧钪鈮铌鈰铈鈳钶鈷钴鈸钹鈹铍鈺钰鈽钸鈿钿鉀钾鉈铊鉉铉鉊𬬿鉋铇鉍铋鉕钷鉛铅鉝𫟷鉞钺鉥𬬸鉦钲鉧𬭁鉨鿭鉬钼鉭钽鉮𬬹鉶铏鉷𫟹鉸铰鉺铒鉿铪銈𫓯銍铚銑铣銓铨銖铢銚铫銛铦銠铑銣铷銥铱銦铟銨铵銩铥銪铕銫铯銬铐銱铞銶𨱇銻锑銼锉鋁铝鋃锒鋅锌鋇钡鋌铤鋏铗鋐𬭎鋗𫓶鋙铻鋝锊鋟锓鋣铘鋥锃鋦锔鋨锇鋩铓鋮铖鋯锆鋰锂鋱铽鋶锍鋹𬬮錀𬬭錁锞錆锖錇锫錈锩錏铔錐锥錒锕錕锟錙锱錚铮錛锛錞𬭚錟锬錠锭錡锜錤𫓹錨锚錩锠錮锢錳锰錸铼鍀锝鍁锨鍃锪鍆钔鍇锴鍈锳鍔锷鍘铡鍚钖鍠锽鍤锸鍥锲鍩锘鍬锹鍭𬭤鍰锾鍶锶鍺锗鎂镁鎄锿鎇镅鎊镑鎓𬭩鎔镕鎘镉鎛镈鎝𨱏鎡镃鎢钨鎣蓥鎦镏鎧铠鎩铩鎪锼鎬镐鎰镒鎲镋鎳镍鎵镓鎶鿔鎸镌鎿镎鏃镞鏇镟鏌镆鏍镙鏏𬭬鏐镠鏑镝鏗铿鏘锵鏜镗鏝镘鏞镛鏤镂鏨錾鏰镚鏵铧鏷镤鏹镪鏺䥽鏻𬭸鐃铙鐄𨱑鐇𫔍鐋铴鐍𫔎鐏𨱔鐐镣鐒铹鐓镦鐔镡鐙镫鐝镢鐠镨鐦锎鐧锏鐨镄鐩𬭼鐫镌鐯䦃鐲镯鐶镮鐽𫟼鐿镱鑈鿭鑊镬鑌镔鑔镲鑕锧鑞镴鑠铄鑣镳鑥镥鑪𬬻鑭镧鑱镵鑲镶鑷镊鑹镩鑼锣鑾銮鑿凿钁䦆閂闩閆闫閈闬閌闶閎闳閏闰閔闵閘闸閡阂閧哄閨闺閫阃閬阆閭闾閶阊閹阉閼阏閽阍閾阈閿阌闃阒闈闱闉𬮱闋阕闌阑闍阇闑𫔶闒阘闓闿闕阙闞阚闠阓闡阐闢辟闤阛闥闼陘陉陝陕隉陧隑𬮿隤𬯎隮𬯀隴陇隸隶雋隽雖虽霑沾霢霡霽霁靄霭靆叇靉叆靚靓靦腼靨靥靷纼鞀鼗鞏巩鞝绱鞽鞒韁缰韉鞯韌韧韍韨韙韪韞韫韡𮧵韮韭頁页頇顸頊顼頍𫠆頎颀頏颃頑顽頒颁頔𬱖頗颇頜颌頠𬱟頡颉頤颐頦颏頫𫖯頮颒頰颊頲颋頴颕頵𫖳頷颔頹颓頽颓顆颗顒颙顓颛顗𫖮顙颡顢颟顥颢顫颤顬颥顰颦顱颅顳颞顴颧颭飐颮飑颯飒颸飔颺飏颻飖颼飕飀飗飈飚飠饣飣饤飥饦飩饨飫饫飭饬飴饴飿饳餄饸餉饷餎饹餏饻餑饽餒馁餕馂餖饾餗𫗧餚肴餛馄餜馃餞饯餱糇餳饧餶馉餷馇餺馎餼饩餾馏餿馊饁馌饃馍饅馒饈馐饉馑饊馓饌馔饗飨饘𫗴饜餍饞馋饢馕馱驮馳驰馹驲馼𫘜駁驳駃𫘝駉𬳶駐驻駑驽駓𬳵駔驵駘骀駙驸駟驷駡骂駢骈駪𬳽駰骃駸骎駼𬳿騁骋騂骍騄𫘧騅骓騊𫘦騌骔騍骒騏骐騑𬴂騖骛騞𬴃騠𫘨騤骙騧䯄騭骘騮骝騱𫘬騵𫘪騶驺騸骟騾骡驀蓦驁骜驂骖驄骢驊骅驌骕驎𬴊驏骣驤骧驥骥驦骦驪骊驫骉骯肮髕髌髖髋鬀剃鬢鬓鬨哄鬮阄鬹鬶魎魉魛鱽魢鱾魨鲀魴鲂魺鲄鮀𬶍鮁鲅鮃鲆鮆𫚖鮈𬶋鮊鲌鮋鲉鮍鲏鮐鲐鮒鲋鮓鲊鮚鲒鮜鲘鮝鲞鮞鲕鮟𩽾鮠𬶏鮡𬶐鮣䲟鮦鲖鮫鲛鮳鲓鮶鲪鮸𩾃鮺鲝鯀鲧鯇鲩鯒鲬鯔鲻鯕鲯鯛鲷鯝鲴鯡鲱鯢鲵鯤鲲鯧鲳鯪鲮鯫鲰鯰鲶鯴鲺鯷鳀鯻𬶟鯽鲫鯿鳊鰁鳈鰂鲗鰃鳂鰆䲠鰉鳇鰊𬶠鰍鳅鰏鲾鰒鳆鰓鳃鰜鳒鰟鳑鰠鳋鰣鲥鰥鳏鰧䲢鰨鳎鰭鳍鰮鳁鰱鲢鰲鳌鰳鳓鰵鳘鰶𬶭鰷鲦鰹鲣鰺鲹鰼鳛鰾鳔鱀𬶨鱂鳉鱅鳙鱇𩾌鱈鳕鱉鳖鱔鳝鱖鳜鱘鲟鱚𬶮鱝鲼鱟鲎鱠鲙鱣鳣鱤鳡鱧鳢鱨鲿鱭鲚鱯鳠鱲𫚭鱸鲈鱺鲡鳧凫鳩鸠鳬凫鳲鸤鳾䴓鴆鸩鴇鸨鴒鸰鴛鸳鴝鸲鴞鸮鴟鸱鴣鸪鴦鸯鴯鸸鴰鸹鴴鸻鴷䴕鵁䴔鵂鸺鵃鸼鵏𬷕鵐鹀鵑鹃鵒鹆鵓鹁鵟𫛭鵠鹄鵪鹌鵮鹐鵯鹎鵷鹓鵾鹍鶄䴖鶇鸫鶉鹑鶊鹒鶓鹋鶖鹙鶚鹗鶠𬸘鶡鹖鶥鹛鶩鹜鶪䴗鶬鸧鶱𬸣鶲鹟鶹鹠鶺鹡鶻鹘鶼鹣鷀鹚鷁鹢鷂鹞鷈䴘鷊鹝鷓鹧鷖鹥鷙鸷鷚鹨鷟𬸦鷥鸶鷦鹪鷫鹔鷭𬸪鷯鹩鷳鹇鷽鸴鷿䴙鸂㶉鸇鹯鸌鹱鸏鹲鸑𬸚鸕鸬鸘鹴鸛鹳鸝鹂鸞鸾鹵卤鹹咸鹺鹾鹼碱麩麸麴麹黌黉黲黪黴霉黶黡黷黩黽黾黿鼋鼇鳌鼈鳖鼉鼍齎赍齏齑齔龀齕龁齗龂齘𬹼齙龅齜龇齟龃齠龆齦龈齧啮齪龊齬龉齮𬺈齯𫠜齲龋齶腭齷龌齼𬺓龎厐龑䶮龔龚龕龛";
if (labelPairs) addPairs(labelPairs);

export const tiers = ["夯","顶级","人上人","NPC","拉完了","论外","待排"];
export const tierLabels = board => board?.labels ? tiers.map((name,i) => board.labels[i] || name) : tiers;
export const names = {tier:"夯拉榜", list:"清单"};
export const maxGames = 10_000;
export const ratingSteps = [0,1,2,3,4,5,6,6.5,7,7.5,8,8.5,9,9.5,10];
export const descriptionLimit = 280;
export const commentLimit = 140;
let characters;
export function textLength(text) {
  if (/^[\x00-\x7f]*$/.test(text)) return text.length;
  if (typeof Intl.Segmenter !== "function") return [...text].length;
  characters ??= new Intl.Segmenter("zh",{granularity:"grapheme"});
  let n = 0;
  for (const _ of characters.segment(text)) n++;
  return n;
}

// No rating and a deliberate zero have different meanings. Keep only
// non-empty fields so unrated games have no extra persistence cost.
export function reviewOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("评分或短评格式不正确。");
  const result = {};
  if (value.rating !== undefined) {
    if (!ratingSteps.includes(value.rating)) throw new Error("请填 0 至 10 分，6 分起可加半分。");
    result.rating = value.rating;
  }
  if (value.comment !== undefined) {
    if (typeof value.comment !== "string") throw new Error("短评必须是文字。");
    const text = value.comment.replace(/\r\n?/g,"\n");
    if (control.test(text.replace(/[\t\n]/g," ")) || /[\ufffe\uffff]/.test(text))
      throw new Error("短评含有无效字符。");
    if (text.length > 32767 || (text.length > commentLimit && textLength(text) > commentLimit))
      throw new Error("短评最多 " + commentLimit + " 字。");
    if (text.trim()) result.comment = text;
  }
  return result.rating !== undefined || result.comment ? result : undefined;
}

export function withReview(board,id,value) {
  if (board.type !== "list" || !board.groups[0].includes(id))
    throw new Error("只能评价清单中的游戏。");
  const reviews = {...board.reviews}, next = reviewOf(value);
  if (next) reviews[id] = next;
  else delete reviews[id];
  return {...board,reviews};
}
// Only lists with a palette key appear on cards. All lists are searchable.
export const listPalette = {red:"朱红",amber:"琥珀",green:"苔绿",teal:"青瓷",blue:"靛蓝",purple:"藤紫",rose:"豆沙"};
export const empty = () => ({boards:[], searches:[]});
const control = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
const validKey = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

export function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("");
}

function line(value, max, field) {
  if (typeof value !== "string" || value.length > max * 2 || !value.trim() || [...value].length > max || control.test(value))
    throw new Error(field + "须为 1 至 " + max + " 个字符的单行文字。");
  return value.trim();
}
export const boardTitle = value => line(value, 160, "名称");

function gameID(id) {
  if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) throw new Error("备份中有无效的 BGG ID。");
  return id;
}

// Shared by the local store, table import and public link codec.
export function optionalText(value, multiline) {
  if (typeof value === "string") {
    if (multiline) value = value.replace(/\r\n?/g,"\n");
    const text = value.trim();
    const fits = multiline ? text.length <= 32767 && textLength(text) <= descriptionLimit :
      text.length <= 20 && [...text].length <= 10;
    if (fits && !control.test(multiline ? value.replaceAll("\n"," ") : value)) return text;
  }
  throw new Error(multiline ? "清单简介最多 " + descriptionLimit + " 字，请勿使用控制字符。" : "档名最多 10 个字符，请使用单行文字。");
}

export function checkBoard({id, type, title, groups, description, labels, cloudIds, color, reviews}) {
  const size = type === "tier" ? tiers.length : type === "list" ? 1 : 0;
  if (!validKey(id) || !size ||
      !Array.isArray(groups) || groups.length !== size) throw new Error("榜单或清单格式不正确。");
  const seen = new Set();
  for (const group of groups) {
    if (!Array.isArray(group)) throw new Error("分组格式不正确。");
    if (seen.size + group.length > maxGames) throw new Error("单份榜单或清单最多保存 10,000 款。");
    for (const game of group) {
      if (seen.has(gameID(game))) throw new Error("一款游戏在同一份榜单或清单中只能出现一次。");
      seen.add(game);
    }
  }
  const board = {id, type, title:boardTitle(title), groups};
  if (reviews !== undefined) {
    if (type !== "list" || !reviews || typeof reviews !== "object" || Array.isArray(reviews))
      throw new Error("清单评价格式不正确。");
    for (const [game,value] of Object.entries(reviews)) {
      if (!seen.has(+game) || String(+game) !== game) throw new Error("评价的游戏不在这份清单中。");
      const entry = reviewOf(value);
      if (entry) (board.reviews ??= {})[game] = entry;
    }
  }
  if (color !== undefined) {
    if (type !== "list" || typeof color !== "string" || !Object.prototype.hasOwnProperty.call(listPalette,color))
      throw new Error("清单颜色无效。");
    board.color = color;
  }
  if (description !== undefined) {
    if (type !== "list") throw new Error("只有清单可以设置简介。");
    const text = optionalText(description,true);
    if (text) board.description = text;
  }
  if (labels !== undefined) {
    if (type !== "tier" || !Array.isArray(labels) || labels.length !== tiers.length - 1)
      throw new Error("自定义档名格式不正确。");
    const values = Array.from(labels,(label,i) => {
      const text = optionalText(label,false);
      return text === tiers[i] ? "" : text;
    });
    if (values.some(Boolean)) board.labels = values;
  }
  if (cloudIds !== undefined) {
    if (!Array.isArray(cloudIds) || cloudIds.length > seen.size)
      throw new Error("云评记录格式不正确。");
    const marked = new Set(cloudIds);
    const ordered = marked.size ? [...seen].filter(id => marked.has(id)) : [];
    if (ordered.length !== cloudIds.length)
      throw new Error("云评记录重复或游戏不在这份清单或榜单中。");
    if (ordered.length) board.cloudIds = ordered;
  }
  return board;
}

export function createBoard(type, title, ids = [], {description, labels, cloudIds, color, reviews} = {}) {
  const groups = Array.from({length:type === "tier" ? tiers.length : 1}, () => []);
  groups[groups.length - 1] = ids.slice();
  return checkBoard({id:key(), type, title, groups, description, labels, cloudIds, color, reviews});
}

// Use the full stored order (including 待排), even for collapsed groups.
export function convertBoard(board) {
  const tier = board.type === "tier";
  return createBoard(tier ? "list" : "tier",board.title,tier ? board.groups.flat() : board.groups[0],
    {cloudIds:board.cloudIds});
}

// Reuse the query's exact spelling rules for names. Never rewrite "@…" in
// quoted game titles, e-mail addresses or a different field's value.
export function renameLists(q, replacements) {
  if (!replacements?.size) return q;
  const token = /"[^"]*"|(^|[\s(!|])(@|([\p{Letter}]+)(?:\s*:\s*|!=|==?))("(?:[^"]|"")*"|[^\s()|"]+)(?=$|[\s()|])/gu;
  const next = q.replace(token,(raw,boundary,prefix,field,value) => {
    if (!prefix || (field && !personalField(field))) return raw;
    const title = replacements.get(fold(listName(value)));
    return title ? boundary + prefix + personalWord(title).slice(1) : raw;
  });
  return next.length <= 1024 ? next : q;
}

function renameSearch(row, replacements) {
  const q = renameLists(row.q,replacements);
  if (q === row.q) return row;
  const defaultTitle = text => [...text].slice(0,32).join("");
  return {...row,q,title:row.title === defaultTitle(row.q) ? defaultTitle(q) : row.title};
}

export function changeBoard(data, board) {
  const next = checkBoard(board);
  const boards = data.boards.slice();
  const i = boards.findIndex(b => b.id === next.id);
  const previous = boards[i];
  let searches = data.searches;
  if (next.type === "list" && next.title !== previous?.title) {
    const word = fold(next.title);
    if (boards.some(b => b !== previous && b.type === "list" && fold(b.title) === word))
      throw new Error("已有同名清单，请换个名称。");
    if (previous && searches.length) {
      const names = new Map([[fold(previous.title),next.title]]);
      const keys = new Set(searches.map(searchKey));
      searches = searches.map(row => {
        const renamed = renameSearch(row,names);
        if (keys.has(searchKey(renamed))) return row;
        keys.add(searchKey(renamed));
        return renamed;
      });
    }
  }
  if (i < 0) boards.push(next);
  else boards[i] = next;
  return {...data, boards, searches};
}

// Saving a shared copy or converting a tier board must leave the original
// list intact. Count code points so even a 160-character title still fits.
function numbered(title, n) {
  const suffix = "（" + n + "）";
  return [...title].slice(0,160 - suffix.length).join("") + suffix;
}

export function localCopy(boards, board) {
  if (board.type !== "list") return board;
  const used = new Set(boards.filter(b => b.type === "list").map(b => fold(b.title)));
  let title = board.title;
  for (let i = 2; used.has(fold(title)); i++) title = numbered(board.title,i);
  return title === board.title ? board : {...board,title};
}

// Use the same punctuation and length limits as the search box. Backups
// can come from a different catalog, so resolve tag names only on use.
function checkSearch({id, title, q, sort}, autoTitle = false) {
  if (!validKey(id)) throw new Error("检索编号无效。");
  if (!orders.has(sort)) throw new Error("检索的排序方式无效。");
  q = normalizeSyntax(line(q,1024,"检索条件")).trim();
  if (!q || q.length > 1024) throw new Error("检索条件不能为空或超过 1,024 个字符。");
  if (autoTitle && title === undefined) title = [...q].slice(0,32).join("");
  return {id, title:line(title,160,"检索名称"), q, sort};
}

function withoutSearch(searches, id) {
  const others = searches.filter(item => item.id !== id);
  if (!validKey(id) || others.length === searches.length)
    throw new Error("找不到这条检索，请重新打开后再试。");
  return others;
}

export function saveSearch(data, {id, title, q, sort}) {
  const searches = data.searches ?? [];
  const others = id === undefined ? searches : withoutSearch(searches,id);
  const next = checkSearch({id:id ?? key(), title, q, sort},true);
  if (others.some(item => item.q === next.q && item.sort === next.sort))
    throw new Error("相同的检索条件和排序已保存。");
  return {...data, searches:[next,...others]};
}

export function deleteSearch(data, id) {
  return {...data, searches:withoutSearch(data.searches ?? [],id)};
}

export const groupOf = (board, id) => board.groups.findIndex(ids => ids.includes(id));
export const countGames = board => board.groups.reduce((sum, ids) => sum + ids.length, 0);

// One move also covers adding, removing (-1), and inserting before another
// game. IDs instead of array positions keep the target stable on removal.
export function move(board, id, group = board.groups.length - 1, before) {
  gameID(id);
  if (group !== -1 && !board.groups[group]) throw new Error("请选择有效的档位。");
  if (before === id) return board;
  const groups = board.groups.map(ids => ids.filter(item => item !== id));
  if (group >= 0) {
    const target = groups[group], at = target.indexOf(before);
    target.splice(at < 0 ? target.length : at, 0, id);
  }
  const cloudIds = group < 0 ? board.cloudIds?.filter(game => game !== id) : board.cloudIds;
  let reviews = board.reviews;
  if (group < 0 && reviews?.[id]) {
    reviews = {...reviews};
    delete reviews[id];
  }
  return checkBoard({...board, groups, cloudIds, reviews});
}

// Boards are the sole persisted source. Suggestions and the worker reuse
// each list's original ID array. Only visible cards read the reverse lookup.
export function listIndex(boards, previous) {
  const lists = boards.filter(b => b.type === "list");
  const same = lists.length === previous?.lists.length && lists.every((b,i) => {
    const old = previous.lists[i];
    return old.id === b.id && old.title === b.title && old.groups[0] === b.groups[0];
  });
  if (same && lists.every((b,i) => b.color === previous.lists[i].color)) return previous;
  const labels = same ? previous.labels : lists.map(({title,groups}) =>
    ({title,words:[fold(title)],count:groups[0].length,ids:groups[0]}))
    .sort((a,b) => b.count - a.count || a.title.localeCompare(b.title,"zh-CN"));
  const memberships = new Map();
  for (const board of lists) for (const id of board.groups[0]) {
    const entries = memberships.get(id);
    if (entries) entries.push(board);
    else memberships.set(id,[board]);
  }
  return {lists, labels, memberships};
}

const version = 5;
const searchKey = item => item.sort + "\0" + item.q;

export function serialize({boards, searches}) {
  return JSON.stringify({format:"BBGS", version, boards, searches});
}

export function parseBackup(text) {
  let input;
  try { input = JSON.parse(text.trim()); }
  catch { throw new Error("无法读取 JSON，请选择 BBGS 备份文件，或粘贴完整的备份文本。"); }
  if (input?.format !== "BBGS" || input.version !== version ||
      !Array.isArray(input.boards) || !Array.isArray(input.searches))
    throw new Error("这不是当前版本的 BBGS 备份。");
  const ids = new Set(), names = new Set();
  const boards = input.boards.map(board => {
    if (!board || ids.has(board.id)) throw new Error("备份中有空白或重复的榜单编号。");
    ids.add(board.id);
    const next = checkBoard(board);
    if (next.type === "list") {
      const word = fold(next.title);
      if (names.has(word)) throw new Error("备份中有同名清单。");
      names.add(word);
    }
    return next;
  });
  const seen = new Set();
  ids.clear();
  const searches = input.searches.map(item => {
    if (!item || ids.has(item.id)) throw new Error("备份中有空白或重复的检索编号。");
    const next = checkSearch(item);
    if (seen.has(searchKey(next))) throw new Error("备份中有重复的检索条件和排序。");
    seen.add(searchKey(next));
    ids.add(next.id);
    return next;
  });
  return {boards, searches};
}

export function mergeBackup(local, incoming) {
  const boards = local.boards.slice();
  const byId = new Map(boards.map(b => [b.id,b]));
  const lists = new Map(boards.filter(b => b.type === "list").map(b => [fold(b.title),b]));
  const renamed = new Map();
  const signature = b => JSON.stringify([b.type,b.title,b.groups,b.description,b.labels,b.cloudIds,b.color,b.reviews]);
  let copies = 0, signatures;
  for (let b of incoming.boards) {
    const conflict = byId.has(b.id), original = b.title;
    if (conflict) {
      signatures ??= new Set(boards.map(signature));
      if (signatures.has(signature(b))) continue;
    }
    if (b.type === "list") {
      const source = b.title;
      let existing;
      for (let n = 2; (existing = lists.get(fold(b.title))); n++) {
        if (signature(existing) === signature(b)) break;
        b = {...b,title:numbered(source,n)};
      }
      if (source !== b.title) renamed.set(fold(source),b.title);
      if (existing) continue;
    }
    if (conflict) b = {...b, id:key()};
    if (conflict || b.title !== original) copies++;
    boards.push(b);
    byId.set(b.id,b);
    if (b.type === "list") lists.set(fold(b.title),b);
    signatures?.add(signature(b));
  }
  const saved = local.searches;
  const keys = new Set(saved.map(searchKey));
  const ids = new Set(saved.map(row => row.id));
  const additions = [];
  let searchCopies = 0, skippedSearches = 0;
  for (let row of incoming.searches) {
    row = renameSearch(row,renamed);
    if (keys.has(searchKey(row))) {
      skippedSearches++;
      continue;
    }
    if (ids.has(row.id)) {
      row = {...row, id:key()};
      searchCopies++;
    }
    additions.push(row);
    keys.add(searchKey(row));
    ids.add(row.id);
  }
  const searches = additions.length ? saved.concat(additions) : saved;
  return {data:{boards,searches}, copies, newBoards:boards.length-local.boards.length,
    newSearches:additions.length, searchCopies, skippedSearches};
}

// Keep manual order intact for dragging and backups. Stable ties follow it too.
export function orderedList(board, mode) {
  if (board?.type !== "list" || !["reverse","high","low"].includes(mode)) return board;
  const ids = board.groups[0].slice();
  if (mode === "reverse") ids.reverse();
  else ids.sort((a,b) => {
    const x = board.reviews?.[a]?.rating, y = board.reviews?.[b]?.rating;
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    return mode === "high" ? y-x : x-y;
  });
  return {...board,groups:[ids]};
}
