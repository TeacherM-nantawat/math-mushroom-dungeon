// รายชื่อฉายาที่เปิดใช้งานใน v1.0.0 (คัดกรองเฉพาะระบบที่เปิดใช้งานจริง ไม่มี Emoji)
export const ACTIVE_ACHIEVEMENTS_LIST = [
  // ปกติ (17 ฉายา)
  { id: 'A01', icon: 'user-check', name: 'วัยรุ่นสร้างตัว', desc: 'มีความมั่งคั่งสุทธิถึง 100,000 MTB', rewardCash: 10000 },
  { id: 'A02', icon: 'gem', name: 'อายุน้อยร้อยล้าน', desc: 'มีความมั่งคั่งสุทธิถึง 1,000,000 MTB', rewardCash: 50000 },
  { id: 'A03', icon: 'building-2', name: 'เจ้าสัวอสังหาฯ', desc: 'ได้ครอบครอง "อพาร์ทเม้นท์และห้องพักให้เช่า" (BZ10)', rewardCash: 25000 },
  { id: 'A04', icon: 'book-open', name: 'พหูสูต', desc: 'มีค่าความรู้ 50 หน่วยขึ้นไป', rewardCash: 15000 },
  { id: 'A05', icon: 'clover', name: 'ลูกรักพระเจ้า', desc: 'มีค่าโชค 50 หน่วยขึ้นไป', rewardCash: 15000 },
  { id: 'A06', icon: 'briefcase', name: 'ผู้ทรงอิทธิพล', desc: 'มีค่าความน่าเชื่อถือ 50 หน่วยขึ้นไป', rewardCash: 15000 },
  { id: 'A07', icon: 'smile', name: 'ผู้เปี่ยมสุข', desc: 'มีค่าความสุข 50 หน่วยขึ้นไป', rewardCash: 15000 },
  { id: 'A08', icon: 'trending-down', name: 'เม่าปีกเหล็ก', desc: 'พอร์ตหุ้นขาดทุน (ติดลบ) เกิน 10,000 MTB', rewardCash: 10000 },
  { id: 'A09', icon: 'crown', name: 'หมาป่าวอลสตรีท', desc: 'พอร์ตหุ้นกำไร (บวก) เกิน 100,000 MTB', rewardCash: 30000 },
  { id: 'A10', icon: 'book-open', name: 'อัจฉริยะข้ามคืน', desc: 'มีคะแนนรวมวิชาคณิตศาสตร์ทะลุ 80 คะแนน', rewardCash: 20000 },
  { id: 'A11', icon: 'graduation-cap', name: 'ปราชญ์เปรื่อง', desc: 'มีค่าความรู้ 100 หน่วยขึ้นไป', rewardCash: 25000 },
  { id: 'A12', icon: 'sun', name: 'สงบจิตสงบใจ', desc: 'มีค่าความสุข 100 หน่วยขึ้นไป', rewardCash: 25000 },
  { id: 'A14', icon: 'store', name: 'เถ้าแก่น้อย', desc: 'ครอบครองธุรกิจส่วนตัวอย่างน้อย 3 สาขา', rewardCash: 30000 },
  { id: 'A15', icon: 'check-circle-2', name: 'ส่งงานตรงเวลา', desc: 'ส่งงานปกติผ่านการตรวจรวม 5 ครั้งขึ้นไป', rewardCash: 15000 },
  { id: 'A16', icon: 'landmark', name: 'มั่งคั่งอย่างมั่นคง', desc: 'มียอดเงินฝากประจำสะสมรวมมากกว่า 50,000 MTB', rewardCash: 25000 },
  { id: 'A18', icon: 'compass', name: 'ผู้ทะยานสู่จุดสูงสุด', desc: 'ก้าวสู่สายอาชีพขั้นที่ 2 ขึ้นไป', rewardCash: 25000 },
  { id: 'A19', icon: 'coins', name: 'มรดกพันล้าน', desc: 'มีความมั่งคั่งสุทธิถึง 500,000 MTB', rewardCash: 35000 },

  // ฉายาลับ (14 ฉายา)
  { id: 'H01', icon: 'alert-octagon', name: 'ล้มละลาย', desc: 'ปล่อยให้เงินสดติดลบเกิน 50,000 MTB', isHidden: true, rewardCash: 50000 },
  { id: 'H02', icon: 'heart-handshake', name: 'สายเปย์ตัวจริง', desc: 'โอนเงินให้เพื่อนรวมกันเกิน 50,000 MTB', isHidden: true, rewardCash: 60000 },
  { id: 'H03', icon: 'bar-chart-3', name: 'เจ้าพ่อตลาดหลักทรัพย์', desc: 'ถือครองหน่วยลงทุนรวมกันเกิน 100 หน่วย', isHidden: true, rewardCash: 80000 },
  { id: 'H04', icon: 'skull', name: 'ทำงานจนตับพัง', desc: 'ปล่อยให้พลังงานติดลบถึง 20 หน่วย', isHidden: true, rewardCash: 50000 },
  { id: 'H05', icon: 'ticket', name: 'เจ้าพ่อหวย', desc: 'ซื้อสลากกินแบ่งรวมแล้วมากกว่า 100 ใบ', isHidden: true, rewardCash: 100000 },
  { id: 'H06', icon: 'shopping-bag', name: 'ลูกค้า V.I.P.', desc: 'ซื้อไอเท็มจากร้านค้ารวมมากกว่า 30 ชิ้น', isHidden: true, rewardCash: 70000 },
  { id: 'H07', icon: 'shield-check', name: 'คนดีศรีสังคม', desc: 'เป็นผู้ค้ำประกันให้เพื่อน 3 คนขึ้นไป', isHidden: true, rewardCash: 80000 },
  { id: 'H08', icon: 'building', name: 'เจ้าสัวอายุน้อย', desc: 'เป็นเจ้าของธุรกิจส่วนตัวรวมกันมากกว่า 10 สาขา', isHidden: true, rewardCash: 120000 },
  { id: 'H09', icon: 'star', name: 'ลูกศิษย์คนโปรด', desc: 'ส่งงานพิเศษผ่านการตรวจมากกว่า 10 ครั้ง', isHidden: true, rewardCash: 100000 },
  { id: 'H10', icon: 'sparkles', name: 'ผู้ถูกเลือกจากสวรรค์', desc: 'มีค่าโชคและความสุขถึง 100 หน่วยพร้อมกัน', isHidden: true, rewardCash: 120000 },
  { id: 'H13', icon: 'link-2', name: 'ราชาเงินกู้', desc: 'มียอดกู้เงินรวมค้างชำระกับธนาคารเกิน 1,000,000 MTB', isHidden: true, rewardCash: 100000 },
  { id: 'H14', icon: 'circle-off', name: 'ผู้หลุดพ้นจากระบบ', desc: 'ปล่อยให้พลังงาน ความรู้ ความสุข และเครดิต เหลือ 0 พร้อมกัน', isHidden: true, rewardCash: 60000 },
  { id: 'H18', icon: 'arrow-down-right', name: 'พอร์ตหุ้นจมดิน', desc: 'มูลค่าพอร์ตหุ้นขาดทุนติดลบสะสมรวมเกิน 30,000 MTB', isHidden: true, rewardCash: 60000 },
  { id: 'H20', icon: 'cpu', name: 'วาฬแห่งวงการคริปโต', desc: 'ถือครองหน่วยลงทุนในคริปโต (CR-PRIM) เกิน 50 หน่วย', isHidden: true, rewardCash: 120000 },

  // ฉายาระดับมหาตำนาน (8 ฉายา)
  { id: 'S01', icon: 'orbit', name: 'ผู้สยบโชคชะตา', desc: 'มีค่าโชคสะสมถึง 1,000 หน่วยขึ้นไป', rewardCash: 1000000 },
  { id: 'S02', icon: 'flame', name: 'ร่างอวตารมหาเทพ', desc: 'มีค่าพลังงาน ความรู้ ความสุข และเครดิต ถึง 1,000 หน่วยพร้อมกัน', rewardCash: 2500000 },
  { id: 'S06', icon: 'trophy', name: 'จักรพรรดิไร้พ่ายแห่งวอลสตรีท', desc: 'มีพอร์ตลงทุนหุ้นได้กำไร (บวก) สะสมเกิน 10,000,000 MTB', rewardCash: 1500000 },
  { id: 'S07', icon: 'diamond', name: 'มหาเศรษฐีหมื่นล้าน', desc: 'มีความมั่งคั่งสุทธิ (Net Worth) แตะระดับ 10,000,000 MTB', rewardCash: 1500000 },
  { id: 'S09', icon: 'vault', name: 'จักรพรรดิผู้ปล่อยกู้แห่งห้องเรียน', desc: 'มียอดเงินฝากประจำสะสมรวมกับธนาคารมากกว่า 10,000,000 MTB', rewardCash: 1000000 },
  { id: 'S11', icon: 'send', name: 'สายเปย์ผู้มั่งคั่งในปฐพี', desc: 'โอนเงินให้เพื่อนรวมกันสะสมเกิน 1,000,000 MTB', rewardCash: 800000 },
  { id: 'S12', icon: 'ticket-check', name: 'จักรพรรดิหวยไทย', desc: 'ซื้อสลากกินแบ่งสะสมรวมมากกว่า 1,000 ใบ', rewardCash: 800000 },
  { id: 'S15', icon: 'scroll-text', name: 'ปราชญ์แห่งขุนเขา', desc: 'ส่งงานปกติและงานพิเศษผ่านการตรวจสะสมรวมกันครบ 100 ครั้งขึ้นไป', rewardCash: 1000000 }
];

// รายชื่อฉายาที่ยังไม่ได้เพิ่มใน v1.0.0 (รอเปิดพร้อมระบบ กิลด์ / สัตว์เลี้ยง / ฟาร์ม / ฟอสซิล / ทายผลบอล)
export const DEFERRED_ACHIEVEMENTS_REPORT = [
  { group: 'ระบบกิลด์', ids: ['A13', 'H12', 'H19', 'S08', 'S13'] },
  { group: 'ระบบสัตว์เลี้ยง', ids: ['A17', 'H11', 'H16', 'S03', 'S04', 'S05'] },
  { group: 'ระบบศูนย์วิจัยฟอสซิล', ids: ['A20', 'H17', 'F01', 'F02', 'S10'] },
  { group: 'ระบบสวนเกษตรกรรม', ids: ['A21', 'A22', 'A23', 'A24', 'A25', 'H21', 'H22', 'H23', 'H24', 'S16', 'S17', 'S18'] },
  { group: 'ระบบทายผลบอล/แตรวูวูเซลา', ids: ['H15', 'S14'] }
];