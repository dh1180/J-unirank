"use strict";

// UI copy is keyed by the Korean source string passed to t(). Admissions data
// and untranslated names keep their original Japanese wording.
const localize = (() => {
  const labels = new Map([
    ["홈", ["Home", "首页"]],
    ["대학 찾기", ["Find schools", "查找大学"]],
    ["대학 검색", ["Find schools", "搜索大学"]],
    ["학과 검색", ["Find majors", "专业搜索"]],
    ["학과 찾기", ["Find majors", "查找专业"]],
    ["편차치 순위", ["Rankings", "偏差值排名"]],
    ["유학생 전형", ["International admissions", "留学生招生"]],
    ["내 점수", ["My scores", "我的成绩"]],
    ["대학군", ["School groups", "大学群"]],
    ["대학 비교", ["Compare schools", "大学对比"]],
    ["관심 대학", ["Saved schools", "收藏大学"]],
    ["관심 학과", ["Saved majors", "收藏专业"]],
    ["마이페이지", ["My page", "个人主页"]],
    ["로그인", ["Sign in", "登录"]],
    ["로그아웃", ["Sign out", "退出登录"]],
    ["회원가입", ["Sign up", "注册"]],
    ["관리자", ["Admin", "管理"]],
    ["투표", ["Vote", "投票"]],
    ["투표 순위", ["Vote rankings", "投票排名"]],
    ["최근 본 대학", ["Recently viewed", "最近浏览的大学"]],
    ["이용약관", ["Terms", "服务条款"]],
    ["개인정보 처리방침", ["Privacy policy", "隐私政策"]],
    ["검색", ["Search", "搜索"]],
    ["등록", ["Register", "注册"]],
    ["목록", ["List", "列表"]],
    ["순위", ["Rank", "排名"]],
    ["대학", ["University", "大学"]],
    ["지역", ["Region", "地区"]],
    ["설립 유형", ["Type", "办学性质"]],
    ["국립", ["National", "国立"]],
    ["공립", ["Public", "公立"]],
    ["사립", ["Private", "私立"]],
    ["전체", ["All", "全部"]],
    ["전국", ["All regions", "全国"]],
    ["학년도 선택", ["Select year", "选择学年"]],
    ["학년도", [" intake", "学年"]],
    ["전체 기준", ["All criteria", "全部标准"]],
    ["전체 연도", ["All years", "全部年份"]],
    ["년 조사", [" survey", "年调查"]],
    ["대학명순", ["School name", "按校名"]],
    ["평균 편차치순", ["Average score", "按平均偏差值"]],
    ["최고 편차치순", ["Highest score", "按最高偏差值"]],
    ["최저 편차치순", ["Lowest score", "按最低偏差值"]],
    ["이름순", ["Name", "按名称"]],
    ["최고 편차치", ["Highest score", "最高偏差值"]],
    ["최저 편차치", ["Lowest score", "最低偏差值"]],
    ["평균 편차치", ["Average score", "平均偏差值"]],
    ["로고 출처", ["Logo source", "校徽来源"]],
    ["대학 공식 사이트 아이콘", ["Official site icon", "大学官网图标"]],
    ["대학 로고 출처", ["University logo source", "大学校徽来源"]],
    ["크기·여백 조정", ["Resized and padded", "已调整尺寸和留白"]],
    ["비교", ["Compare", "对比"]],
    ["평균 ", ["Avg. ", "平均 "]],
    ["합격자 최저점", ["Lowest admitted score", "录取最低分"]],
    ["출원 자격", ["Eligibility", "报考资格"]],
    ["본고사", ["University exams", "校内考"]],
    ["선발 기준", ["Selection criteria", "选拔标准"]],
    ["참고 점수", ["Reference score", "参考分数"]],
    ["최저점 미명시", ["No minimum specified", "未注明最低分"]],
    ["도일 전 입학허가", ["Pre-arrival admission", "赴日前录取"]],
    ["EJU 이용 과목", ["Required EJU subjects", "采用的 EJU 科目"]],
    ["최저점 보기", ["Past scores", "查看最低分"]],
    ["조건 보기", ["Requirements", "查看条件"]],
    ["본고사 보기", ["Exams", "查看校内考"]],
    ["전형 보기", ["Admissions", "查看招生方式"]],
    ["EJU 과목", ["EJU subjects", "EJU 科目"]],
    ["요강 확인", ["Guidelines", "招生简章"]],
    ["미확인", ["Unverified", "未确认"]],
    ["비교할 대학 추가", ["Add a school", "添加对比大学"]],
    ["검색 결과가 없어요.", ["No results found.", "没有搜索结果。"]],
    ["비교에서 삭제", ["Remove", "移出对比"]],
    ["전국 순위", ["National rank", "全国排名"]],
    ["편차치 범위", ["Score range", "偏差值范围"]],
    ["학과별 편차치", ["Scores by major", "各专业偏差值"]],
    [
      "공개된 점수 요건만 비교해요. 합격 가능성이나 최종 출원 자격을 뜻하지 않아요. 과목·서류·성적 유효기간은 원문을 확인하세요.",
      [
        "Only published score criteria are compared. Check the guidelines for subjects, documents and score validity. A match does not guarantee eligibility or admission.",
        "仅对照已公布的成绩要求，不能据此判断录取概率或最终报考资格。请查阅招生简章，确认科目、材料和成绩有效期。",
      ],
    ],
    [
      "관련 전공을 포함했어요. ",
      ["Includes related majors. ", "包含相关专业。"],
    ],
    [
      "학과별 예상 편차치는 전형별 수치와 다를 수 있어요. BF는 기준선 미산정입니다.",
      [
        "Estimates by major can vary by admission route. BF means no threshold was set.",
        "专业预估偏差值与各招生方式的偏差值可能不同。BF 表示未设定分数线。",
      ],
    ],
    [
      "합격자 최저점은 지난 입시 결과예요. 본고사 정보가 없는 전형은 필터에서 제외되며, 필기 없음에는 면접·구술 전형이 포함될 수 있어요.",
      [
        "Minimum scores are from past admissions. Exam filters exclude unverified routes. Schools without a written test may still require an interview or oral exam.",
        "最低分来自往年录取结果。筛选校内考时会排除信息未确认的招生方式。无笔试可能仍需面试或口试。",
      ],
    ],
    [
      "전국 순위는 전체 모집단위의 평균 편차치 기준이에요. 검색하거나 정렬해도 순위는 유지돼요.",
      [
        "National ranks use each university’s average across all scored programs. Searching or sorting preserves the national rank.",
        "全国排名按各大学所有有分值的招生单位的平均偏差值计算。搜索和排序不影响排名。",
      ],
    ],
    ["출원 기준", ["Requirements", "报考条件"]],
    ["모집단위", ["Programs", "招生单位"]],
    ["대학 목록", ["Universities", "大学列表"]],
    ["대학명", ["University", "大学名称"]],
    ["설립 · 지역", ["Type · Region", "性质 · 地区"]],
    ["관심 · 비교", ["Save · Compare", "收藏 · 对比"]],
    ["초기화", ["Reset", "重置"]],
    ["산정 기준 및 출처", ["Method and sources", "计算标准与来源"]],
    [
      "하트를 눌러 관심 대학을 저장하세요.",
      ["Tap the heart to save a school.", "点击爱心收藏大学。"],
    ],
    [
      "조건에 맞는 결과가 없어요.",
      ["No results match your filters.", "没有符合条件的结果。"],
    ],
    ["검색 초기화", ["Clear search", "重置搜索"]],
    ["데이터와 산정 기준", ["Data and methodology", "数据与计算方法"]],
    ["점수 비교와 본고사", ["Score matching and exams", "成绩对照与校内考"]],
    [
      "대학 정보와 로고",
      ["University information and logos", "大学信息与校徽"],
    ],
    ["편차치", ["Hensachi", "偏差值"]],
    [
      "연도와 배점을 확인하세요. 출원 자격은 합격을 보장하지 않아요.",
      [
        "Check the year and scoring scale. Meeting the requirements does not guarantee admission.",
        "请确认年份和分值。符合报考条件不保证录取。",
      ],
    ],
    [
      "이 대학의 유학생 전형을 아직 확인하지 못했어요. 대학이 기준을 공개하지 않았다는 뜻은 아니에요.",
      [
        "We have yet to verify this school’s international admissions details. It may have published its criteria.",
        "本站尚未确认这所大学的留学生招生信息，学校可能已公布相关标准。",
      ],
    ],
    ["위", ["", "名"]],
    ["학과별 편차치 보기", ["View scores by major", "查看各专业偏差值"]],
    [
      "모든 모집단위가 BF라서 평균과 전국 순위를 산정하지 않았어요.",
      [
        "All programs are marked BF, so there is no average or national rank.",
        "所有招生单位均为 BF，未计算平均值和全国排名。",
      ],
    ],
    ["모집단위별 원자료", ["Source data by program", "各招生单位原始数据"]],
    [
      "수록 학부 및 모집단위",
      ["Faculties and programs", "已收录的学部与招生单位"],
    ],
    ["닫기", ["Close", "关闭"]],
    ["목록에서 삭제했어요.", ["Removed from the list.", "已从列表中移除。"]],
    [
      "대학 비교에서 한 곳을 먼저 제외하세요.",
      [
        "Remove a school from the comparison first.",
        "请先从对比列表移除一所大学。",
      ],
    ],
    [
      "대학은 3개까지 비교할 수 있어요.",
      ["Compare up to three schools at a time.", "最多可对比三所大学。"],
    ],
    ["관심 대학에 저장했어요.", ["School saved.", "已收藏大学。"]],
    ["대학 비교에 추가했어요.", ["Added to comparison.", "已添加至对比列表。"]],
    ["전체 편차치", ["All scores", "全部偏差值"]],
    ["65 이상", ["65 or higher", "65 及以上"]],
    ["45 미만", ["Below 45", "低于 45"]],
    ["BF 제외", ["Exclude BF", "不含 BF"]],
    ["BF만", ["BF only", "仅 BF"]],
    ["편차치 높은순", ["Highest first", "偏差值从高到低"]],
    ["편차치 낮은순", ["Lowest first", "偏差值从低到高"]],
    ["학과 구분 없음", ["No major specified", "未划分专业"]],
    ["학부", ["Faculty", "学部"]],
    ["학과 · 모집단위", ["Major · Program", "专业 · 招生单位"]],
    ["예상 편차치", ["Est. score", "预估偏差值"]],
    ["관심 · 대학 비교", ["Save · Compare", "收藏 · 大学对比"]],
    ["바로 검색", ["Quick search", "快捷搜索"]],
    ["건", [" results", "条"]],
    ["일치하는 학과가 없어요.", ["No matching majors.", "没有匹配的专业。"]],
    ["학과·학부 검색", ["Search majors or faculties", "搜索专业或学部"]],
    ["개 모집단위", [" programs", "个招生单位"]],
    [
      "2027학년도 학부·학과별 예상 편차치 · BF는 기준선 미산정",
      [
        "2027 estimates by faculty and major · BF means no threshold was set",
        "2027 学年学部及专业预估偏差值 · BF 表示未设定分数线",
      ],
    ],
    ["구제국대", ["Former Imperial Universities", "旧帝国大学"]],
    ["소케이", ["Sōkei", "早庆"]],
    ["소케이조치", ["Sōkei Jōchi", "早庆上智"]],
    ["칸칸도리츠", ["Kankandōritsu", "关关同立"]],
    ["닛토코마센", ["Nittōkomasen", "日东驹专"]],
    ["산킨코류", ["Sankinkōryū", "产近甲龙"]],
    ["일본어 (작문 제외)", ["Japanese (excl. writing)", "日语（不含作文）"]],
    ["작문", ["Writing", "作文"]],
    ["종합과목", ["Japan and the World", "综合科目"]],
    ["물리", ["Physics", "物理"]],
    ["화학", ["Chemistry", "化学"]],
    ["생물", ["Biology", "生物"]],
    ["이과 2과목", ["Two sciences", "两门理科"]],
    ["수학", ["Mathematics", "数学"]],
    ["수학 1", ["Math 1", "数学 1"]],
    ["수학 2", ["Math 2", "数学 2"]],
    ["본고사 없음", ["No university exam", "无校内考"]],
    ["필기 없음", ["No written test", "无笔试"]],
    ["면접", ["Interview", "面试"]],
    ["면접 없음", ["No interview", "无面试"]],
    ["구술", ["Oral exam", "口试"]],
    ["소논문", ["Essay", "小论文"]],
    ["필기", ["Written test", "笔试"]],
    ["영어", ["English", "英语"]],
    ["일본어", ["Japanese", "日语"]],
    ["이과", ["Science", "理科"]],
    ["실기", ["Practical test", "实技考试"]],
    ["서류 심사", ["Document review", "材料审核"]],
    ["점수 충족", ["Meets score criteria", "成绩达标"]],
    ["점수 부족", ["Below minimum", "成绩不足"]],
    ["추가 확인", ["Check details", "需进一步确认"]],
    [
      "같은 전형에서 선택한 조건을 모두 확인한 경우만 표시해요.",
      [
        "Only routes matching every selected condition are shown.",
        "仅显示同一招生方式中已确认符合全部所选条件的结果。",
      ],
    ],
    ["확인된 전형", ["Verified routes", "已确认的招生方式"]],
    ["전체 대학군", ["All groups", "所有大学群"]],
    ["개교", [" schools", "所"]],
    ["EJU 성적", ["EJU scores", "EJU 成绩"]],
    ["점수 지우기", ["Clear scores", "清空成绩"]],
    ["수학 코스", ["Math course", "数学课程"]],
    ["코스 1", ["Course 1", "课程 1"]],
    ["코스 2", ["Course 2", "课程 2"]],
    ["선택 과목", ["Electives", "选考科目"]],
    [
      "영어 · 일본어 자격 점수",
      ["English and Japanese test scores", "英语和日语考试成绩"],
    ],
    ["TOEFL 척도", ["TOEFL scale", "托福计分制"]],
    ["JLPT 합격 급수", ["JLPT level passed", "已通过的 JLPT 等级"]],
    ["선택 안 함", ["None", "未选择"]],
    [
      "응시한 과목만 입력하세요. 점수는 새로고침하면 지워지며 서버로 보내지 않아요.",
      [
        "Enter only subjects you took. Scores stay on this device until you refresh the page.",
        "仅填写已考科目。成绩不会发送至服务器，刷新页面后会清除。",
      ],
    ],
    ["내 점수로 찾기", ["Find by score", "按成绩查找"]],
    [
      "이과는 2과목까지만 입력하세요.",
      ["Choose up to two science subjects.", "理科最多可填两门。"],
    ],
    ["점수 범위를 확인하세요.", ["Check the score range.", "请确认成绩范围。"]],
    [
      "점수를 하나 이상 입력하거나 JLPT 합격 급수를 선택하세요.",
      [
        "Enter a score or select your JLPT level.",
        "请至少填写一项成绩或选择已通过的 JLPT 等级。",
      ],
    ],
    [
      " 과목·척도 확인",
      [" · Check subject and scale", " · 请确认科目及计分制"],
    ],
    [" 미입력", [" · Missing", " · 未填写"]],
    ["기준 N", ["Required N", "要求 N"]],
    [" 입력 완료", [" · Entered", " · 已填写"]],
    [" 또는 ", [" or ", " 或 "]],
    [
      "별도 조건 또는 대체 기준을 모집요강에서 확인하세요.",
      [
        "Check the guidelines for additional or alternative criteria.",
        "请查阅招生简章，确认其他要求或替代标准。",
      ],
    ],
    ["이 대학 본고사", ["University exams", "该校校内考"]],
    ["과거 합격자 최저점", ["Past minimum scores", "往年录取最低分"]],
    [
      "세션이 변경됐어요. 다시 로그인하세요.",
      ["Your session changed. Sign in again.", "登录状态已变化，请重新登录。"],
    ],
    [
      "저장 실패 · 마이페이지에서 다시 시도하세요.",
      [
        "Could not save. Try again from My page.",
        "保存失败，请在个人主页重试。",
      ],
    ],
    [
      "계정에 저장한 점수만 다음 로그인에도 유지돼요.",
      [
        "Only scores saved to your account will be available next time.",
        "下次登录时仅保留已保存到账户的成绩。",
      ],
    ],
    [
      "응시한 과목만 입력하세요. 로그인 후 직접 저장한 경우에만 점수를 서버로 보내요.",
      [
        "Enter only subjects you took. Scores are sent to the server only when you sign in and choose to save them.",
        "仅填写已考科目。只有登录并选择保存后才会将成绩发送至服务器。",
      ],
    ],
    ["계정에 점수 저장", ["Save scores to account", "保存成绩到账户"]],
    ["관심 해제", ["Unsave", "取消收藏"]],
    ["해제 확인", ["Confirm removal", "确认取消"]],
    ["취소", ["Cancel", "取消"]],
    ["입시 정보", ["Admissions", "招生信息"]],
    ["관심 저장", ["Save", "收藏"]],
    ["비교 제외", ["Remove", "移出对比"]],
    [
      "비교할 대학을 2~3곳 선택하세요.",
      [
        "Select two or three schools to compare.",
        "请选择两至三所大学进行对比。",
      ],
    ],
    ["비교하기", ["Compare", "开始对比"]],
    [
      "검색어와 일치하는 항목이 없어요.",
      ["Nothing matches your search.", "没有匹配的结果。"],
    ],
    ["아직 저장한 대학이 없어요.", ["No saved schools yet.", "尚未收藏大学。"]],
    [
      "관심 학과·모집단위",
      ["Saved majors and programs", "收藏的专业和招生单位"],
    ],
    ["아직 저장한 학과가 없어요.", ["No saved majors yet.", "尚未收藏专业。"]],
    ["저장한 점수", ["Saved scores", "已保存的成绩"]],
    ["수정", ["Edit", "编辑"]],
    ["저장 점수 삭제", ["Delete saved scores", "删除已保存的成绩"]],
    ["계정 설정", ["Account settings", "账户设置"]],
    ["닉네임", ["Display name", "昵称"]],
    ["변경하기", ["Update", "修改"]],
    ["회원 탈퇴", ["Delete account", "注销账户"]],
    [
      "탈퇴하면 이 계정의 관심 목록, 저장한 점수와 활동 기록을 복구할 수 없어요.",
      [
        "Deleting this account permanently removes your favorites, saved scores and activity history.",
        "注销账户后，收藏列表、已保存的成绩和活动记录将无法恢复。",
      ],
    ],
    ["현재 비밀번호", ["Current password", "当前密码"]],
    [
      "계정 삭제에 동의합니다.",
      ["I agree to delete my account.", "我同意删除账户。"],
    ],
    ["영구 삭제", ["Delete permanently", "永久删除"]],
    [
      "계정에 반영되지 않은 변경이 있어요.",
      ["You have unsaved changes.", "你有尚未保存的更改。"],
    ],
    ["다시 저장", ["Try saving again", "重新保存"]],
    ["내 계정으로 복사", ["Copy to my account", "复制到我的账户"]],
    ["정렬", ["Sort", "排序"]],
    ["최근 저장순", ["Recently saved", "最近收藏"]],
    ["편차치순", ["By score", "按偏差值"]],
    [
      "2027학년도 가와이주쿠 학부·학과별 예상 편차치(2026년 11월 기준)로 계산했어요. 합격 가능성 50%를 예상하는 구간의 기준값이며, 실제 합격자 점수나 대학 교육의 질을 뜻하지 않아요.",
      [
        "The rankings use Kawai-Juku’s November 2026 estimates for 2027 admission. Hensachi is the standardized score band associated with an estimated 50% chance of admission. It measures neither actual admitted scores nor teaching quality.",
        "排名依据河合塾于 2026 年 11 月公布的 2027 学年学部及专业预估偏差值。该分值代表预计录取概率为 50% 的分数区间，不能用来衡量实际录取分数或教学质量。",
      ],
    ],
    [
      "대학별로 편차치가 있는 모든 모집단위의 값을 더해 해당 모집단위 수로 나눠요. 모집인원과 관계없이 각 모집단위를 한 번씩 반영해요. BF는 계산에서 빼고, 전부 BF인 대학은 순위를 매기지 않아요. 평균을 반올림하기 전에 높은 순으로 순위를 매기고, 평균이 같으면 공동 순위예요. 화면에는 소수 셋째 자리까지 표시해요.",
      [
        "Each program with a numeric score carries equal weight regardless of enrollment. We exclude BF entries. Universities with no numeric scores remain unranked. We rank by the unrounded mean, allow ties and display three decimal places.",
        "每个有偏差值的招生单位权重相同，与招生人数无关。计算平均值时排除 BF。全部为 BF 的大学不参与排名。按未四舍五入的平均值从高到低排序，同分并列，显示至小数点后三位。",
      ],
    ],
    [
      "학과와 세부 전공은 원자료에 나온 약칭을 사용해요. 학과명이 없으면 학부나 계열로 표시해요. 학부·학과별 예상 편차치는 전형별 편차치, 실제 합격 최저점, 유학생 전형 점수와 달라요. 한국어 번역명과 관련 검색어를 함께 사용해요. 예를 들어 컴공을 검색하면 정보공학과 컴퓨터과학 등도 나와요. 정확한 명칭은 일본어 표기와 각 행의 원문을 확인하세요.",
      [
        "Program names use the abbreviations published in the source, or the faculty or field when a major is unspecified. Estimates differ from route-specific scores, past minima and international admissions requirements. Searches include related terms such as computer science and information engineering. See the Japanese source for official names.",
        "专业和方向采用原资料中的简称。未注明专业时显示学部或学科类别。预估偏差值与各招生方式的偏差值、实际录取最低分和留学生要求有区别。搜索包含韩语译名和相关词，例如计算机科学和信息工程。正式名称请参阅日语原文。",
      ],
    ],
    [
      "합격자 최저점은 과거 합격자 중 공개된 최저 성적이에요. 출원 자격은 지원에 필요한 조건이고, 선발 기준은 대학이 심사에 쓰는 기준이에요. 서로 다른 연도, 과목과 만점은 직접 비교하기 어려워요. 미확인은 자료를 확보하지 못한 경우예요. 지원 전 반드시 대학별 최신 모집요강을 확인하세요. JASSO 도일 전 입학허가 조사 자료는 조사 시점의 정보예요. 참고 점수는 실제 합격자 최저점과 구별해요.",
      [
        "Minimum admitted scores are historical results. Eligibility describes what you need to apply, while selection criteria describe how a university evaluates candidates. Check the year, subjects and scale before comparing scores. Unverified means our data is incomplete. JASSO pre-arrival information reflects the survey date. Reference scores differ from past minima. Always check the latest guidelines before applying.",
        "录取最低分取自往年实际结果。报考资格是申请条件，选拔标准是大学评审申请的依据。请注意不同年份、科目和满分的差异。未确认表示本站尚未取得资料。JASSO 赴日前录取调查反映调查时的情况。参考分与实际录取最低分有别。报考前请查阅最新招生简章。",
      ],
    ],
    [
      "작문 포함 여부와 수학 코스를 구분하고 공개된 출원 자격 중 입력한 점수만 비교해요. 필수 과목을 입력하지 않았거나 별도 조건이 있으면 추가 확인이 필요해요. JASSO 이용교 조사와 도일 전 입학허가 조사는 입학 연도에 따른 점수 판정에 쓰지 않아요. 본고사 없음은 대학 자체 시험이 없다고 확인한 경우예요. EJU·어학 점수나 서류 심사는 필요할 수 있어요.",
      [
        "We compare your entries against published requirements, accounting for writing and math courses. Check missing subjects and additional conditions. JASSO surveys on EJU use and pre-arrival admission are excluded from matching. Even without a university exam, schools may require EJU results, language scores or document review.",
        "按作文是否计分及数学课程区分，仅对照已填写成绩与公布的报考条件。缺少必考科目或存在额外要求时需进一步核实。JASSO 的 EJU 利用校和赴日前录取调查不参与成绩判定。即使无校内考，仍可能要求 EJU 成绩、语言成绩或材料审核。",
      ],
    ],
    [
      "입시에서 흔히 쓰는 대학 묶음이에요. 여러 대학군에 속할 수 있고, 순위는 전국 기준이에요.",
      [
        "These are common admissions groups. A school may belong to multiple groups. Ranks are national.",
        "这些是日本升学时常用的大学群。一所大学可同时属于多个大学群。排名均为全国排名。",
      ],
    ],
    [
      "문부과학성 학교 코드(2026년 5월 잠정판)의 설립 유형과 본부 소재지를 기준으로 했어요. 2027년 신설·변경 예정 교명이 포함돼요. 한국어 교명과 학부·학과명은 검색용 번역이에요. 영문명은 문부과학성 영문 대학 목록을 참고했어요. 대학 식별용 로고와 공식 사이트 아이콘의 출처는 대학 상세에서 확인할 수 있어요. 각 로고의 권리는 해당 권리자에게 있어요.",
      [
        "School type and head office location follow MEXT’s provisional school codes from May 2026. Names include planned openings and renamings in 2027. Korean translations aid searches. English names follow MEXT’s English list. University details link to the sources of all logos and site icons. All marks belong to their respective owners.",
        "大学性质及总部所在地依据文部科学省 2026 年 5 月暂定学校代码。校名包括计划于 2027 年新设或更名的大学。韩语译名用于搜索，英文名称参考文部科学省英文大学名录。校徽及官网图标来源见各大学详情，相关权利归原权利人所有。",
      ],
    ],
    ["컴퓨터공학", ["Computer Science", "计算机科学"]],
    ["경영학", ["Management", "经营学"]],
    ["기계공학", ["Mechanical Engineering", "机械工程"]],
    ["경제학", ["Economics", "经济学"]],
    ["의학과", ["Medicine", "医学"]],
    ["간호학", ["Nursing", "护理学"]],
    ["대학 순위", ["Rankings", "大学排名"]],
    ["메뉴", ["Menu", "菜单"]],
    [
      "대학, 학부, EJU 또는 JLPT 검색",
      ["University, faculty, EJU or JLPT", "搜索大学、学部、EJU 或 JLPT"],
    ],
    [
      "대학명, 학과명, 지역을 검색하세요",
      ["Search universities, majors or regions", "搜索大学、专业或地区"],
    ],
    ["2027학년도", ["2027 intake", "2027 学年"]],
    ["개 대학", [" schools", " 所大学"]],
    ["유학생", ["International", "留学生"]],
    ["대학·학과", ["University & major", "大学与专业"]],
    ["전형 찾기", ["admissions", "招生查询"]],
    ["입결 찾기", ["Admissions", "入学查询"]],
    ["내 점수와 비교", ["Check my scores", "对照我的成绩"]],
    [
      "EJU 일본어 (작문 제외)",
      ["EJU Japanese (excl. writing)", "EJU 日语（不含作文）"],
    ],
    ["점", [" pts", " 分"]],
    ["출원 기준 비교", ["Check eligibility", "对照报考条件"]],
    ["대학 둘러보기", ["Explore universities", "浏览大学"]],
    ["내 점수로 대학 찾기", ["Find schools by score", "按成绩查找大学"]],
    [
      "각 대학의 모집단위별 예상 편차치를 평균해 산정한 전국 순위예요.",
      [
        "National ranks are based on each university’s average estimated hensachi across its programs.",
        "按各大学所有招生单位的平均预估偏差值计算全国排名。",
      ],
    ],
    [
      "EJU와 어학 성적을 학부별 출원 기준과 비교하세요.",
      [
        "Compare your EJU and language scores with each faculty’s requirements.",
        "将 EJU 和语言成绩与各学部的报考要求进行对照。",
      ],
    ],
    [
      "최대 3개 대학의 편차치와 유학생 전형을 비교하세요.",
      [
        "Compare hensachi and international admissions at up to three universities.",
        "最多可对比三所大学的偏差值与留学生招生信息。",
      ],
    ],
    [
      "대학군을 선택하면 소속 대학을 평균 편차치순으로 볼 수 있어요.",
      [
        "Select a group to see its schools ranked by average hensachi.",
        "选择大学群，按平均偏差值查看成员大学。",
      ],
    ],
    [
      "대학 평균 편차치 순위",
      ["Average hensachi rankings", "大学平均偏差值排名"],
    ],
    ["대학군별 순위", ["Rankings by group", "大学群排名"]],
    [
      "유학생 합격자 최저점",
      ["Minimum scores for international admits", "留学生录取最低分"],
    ],
    ["본고사 유형별 전형", ["Admissions by exam type", "按校内考类型查询"]],
    ["내 점수로 학과 찾기", ["Find majors by score", "按成绩查找专业"]],
    ["전체 대학 선호도 순위", ["Popularity rankings", "大学人气排名"]],
    ["대학 1:1 선호도 투표", ["Head-to-head voting", "大学一对一投票"]],
    ["빠른 입결 탐색", ["Quick links", "快捷查询"]],
    [
      "데이터 출처 및 산정 기준",
      ["Sources and methodology", "数据来源与计算方法"],
    ],
    [
      "2027학년도 편차치 예측 기준 · 대학 본부 소재지 기준",
      [
        "2027 hensachi estimates · Main university locations",
        "2027 学年预估偏差值 · 地区以大学总部为准",
      ],
    ],
    [
      "편차치가 있는 결과만 보기",
      ["Scored programs only", "仅查看有偏差值的结果"],
    ],
    ["대학 홈페이지", ["Official site", "大学官网"]],
    ["유학생 전형 원문", ["Admissions source", "留学生招生原文"]],
    ["링크 복사", ["Copy link", "复制链接"]],
    ["학과", ["Major", "专业"]],
    ["전체 보기", ["View all", "查看全部"]],
    ["모집단위 수", ["Programs", "招生单位数"]],
    ["학부 수", ["Faculties", "学部数"]],
    ["유학생 전형 자료 수", ["Admissions records", "留学生招生资料数"]],
    ["본고사 정보 수", ["Exam records", "校内考信息数"]],
    ["편차치 범위 차이", ["Score spread", "偏差值跨度"]],
    [
      "J-unirank에 수록된 자료 기준입니다. 미수록 대학은 제외하며 자료 수는 실제 모집인원과 다릅니다.",
      [
        "Counts cover records for universities listed on J-unirank. The number of places available may differ.",
        "仅统计 J-unirank 已收录的大学。资料条数与实际招生人数不同。",
      ],
    ],
    ["복사 완료", ["Copied", "已复制"]],
    ["대학 지표", ["Indicators", "大学指标"]],
    ["AI 입결", ["AI search", "AI 查询"]],
    ["대학 투표", ["Vote", "大学投票"]],
    ["나의 TOP 10", ["My top 10", "我的前十名"]],
    ["개인정보처리방침", ["Privacy policy", "隐私政策"]],
    ["불러오는 중…", ["Loading…", "加载中…"]],
    ["VS 투표 참여하기", ["Start voting", "参加投票"]],
    ["현재 순위 보기", ["View rankings", "查看当前排名"]],
    [
      "개인 모드 · 이 브라우저에만 저장하고 전체 순위에는 반영하지 않아요.",
      [
        "Personal mode · Votes stay in this browser and do not affect the public ranking.",
        "个人模式 · 投票仅保存在此浏览器，不计入总排名。",
      ],
    ],
    ["선택하기", ["Choose", "选择"]],
    ["입결 정보 보기", ["View admissions", "查看招生信息"]],
    ["당신의 선택, 대학 투표", ["Pick a university", "大学人气投票"]],
    [
      "둘 다 합격했다면 어느 대학에 진학할 건가요?",
      [
        "If both accepted you, which would you attend?",
        "如果两所大学都录取了你，你会选择哪一所？",
      ],
    ],
    [
      "고르기 어려우면 다음 대진으로 건너뛸 수 있어요.",
      ["Can’t decide? Skip to the next pair.", "难以选择时可跳至下一组。"],
    ],
    ["내 투표", ["My votes", "我的投票"]],
    ["회", [" votes", "次"]],
    ["건너뛰고 다음 대진", ["Skip this pair", "跳至下一组"]],
    ["나의 선호도 결과 만들기", ["Get my results", "生成偏好结果"]],
    [
      "선택한 대학 중 최대 10곳을 순위로 볼 수 있어요.",
      [
        "See up to ten of your picks in order.",
        "可查看所选大学中排名前十的学校。",
      ],
    ],
    ["선택", ["Choose", "选择"]],
    ["건너뛰기", ["Skip", "跳过"]],
    [
      "개인 점수는 이 기기의 선택 기록으로 계산한 Elo 점수예요.",
      [
        "Personal Elo ratings use your choices on this device.",
        "个人 Elo 分数根据此设备上的选择记录计算。",
      ],
    ],
    [
      "투표 결과는 이용자의 선호도를 보여 주며, 대학의 공식 평가와는 무관합니다.",
      [
        "Voting reflects user preferences only. It is independent of official university assessments.",
        "投票结果仅反映用户偏好，与大学的官方评价无关。",
      ],
    ],
    ["더 보기", ["Show more", "查看更多"]],
    ["초기 점수 미리보기", ["Initial ratings", "初始分数预览"]],
    ["선호도 순위", ["Popularity", "人气排名"]],
    [
      "개인 모드에서는 전체 투표를 집계하지 않아요. 평균 편차치로 계산한 초기 점수만 표시합니다.",
      [
        "Personal mode has no global vote totals. Initial ratings use each school’s average hensachi.",
        "个人模式不统计全站投票，仅显示根据平均偏差值计算的初始分数。",
      ],
    ],
    [
      "첫 투표 전이라 초기 점수만 표시해요. ",
      [
        "Only initial ratings are shown until the first vote. ",
        "首次投票前仅显示初始分数。",
      ],
    ],
    [
      "평균 편차치로 초기 점수를 정하고 VS 투표마다 Glicko-2로 점수를 갱신해요. 투표 수가 적은 대학은 순위가 크게 바뀔 수 있어요.",
      [
        "Ratings start from average hensachi and update with Glicko-2 after every vote. Ranks may shift significantly for schools with few votes.",
        "初始分数依据平均偏差值计算，每次投票后通过 Glicko-2 更新。票数较少的大学排名可能大幅波动。",
      ],
    ],
    [
      "나의 대학 선호도 결과",
      ["My university preferences", "我的大学偏好结果"],
    ],
    ["결과 텍스트 복사", ["Copy results", "复制结果文本"]],
    ["결과 링크 복사", ["Copy result link", "复制结果链接"]],
    [
      "링크를 가진 사람은 누구나 이 결과를 볼 수 있어요. 비회원 결과는 30일 동안 보관합니다.",
      [
        "Anyone with the link can view these results. Guest results expire after 30 days.",
        "任何持有链接的人都可查看此结果。访客结果保留 30 天。",
      ],
    ],
    ["복사했어요.", ["Copied.", "已复制。"]],
    ["복사할 내용", ["Text to copy", "要复制的内容"]],
    [
      "선택한 내용을 직접 복사해 주세요.",
      ["Copy the selected text manually.", "请手动复制选中的内容。"],
    ],
    ["대학 정보 보기", ["View university", "查看大学信息"]],
    [
      "결과 링크가 만료되었거나 존재하지 않아요.",
      [
        "This result link has expired or does not exist.",
        "结果链接已过期或不存在。",
      ],
    ],
    [
      "투표 정보가 만료되었어요. 대진을 다시 불러와 주세요.",
      [
        "This pair has expired. Reload to continue.",
        "投票信息已过期，请重新加载。",
      ],
    ],
    [
      "요청이 많아요. 잠시 후 다시 시도해 주세요.",
      ["Too many requests. Please try again soon.", "请求过多，请稍后重试。"],
    ],
    [
      "정보를 불러오지 못했어요. 연결을 확인해 주세요.",
      ["Unable to load. Check your connection.", "无法加载，请检查网络连接。"],
    ],
    ["다시 불러오기", ["Reload", "重新加载"]],
    ["내 투표 결과", ["My results", "我的投票结果"]],
    ["회 투표", [" votes", "次投票"]],
    [
      "저장된 투표 결과가 없어요.",
      ["No saved results yet.", "尚未保存投票结果。"],
    ],
    ["대학 투표하기", ["Vote for universities", "大学投票"]],
    ["투표하기", ["Vote", "投票"]],
    ["최근 투표", ["Recent votes", "最近投票"]],
    ["최근 투표한 기록이 없어요.", ["No recent votes.", "暂无最近投票记录。"]],
    ["전체 회원", ["Total users", "用户总数"]],
    ["유효 세션", ["Active sessions", "有效会话"]],
    ["소셜 가입", ["Social sign-ups", "第三方注册"]],
    ["저장 대학", ["Saved schools", "已收藏大学"]],
    ["저장 학과", ["Saved majors", "已收藏专业"]],
    ["누적 투표", ["Total votes", "累计投票"]],
    ["아이디", ["Username", "用户名"]],
    ["가입 방식", ["Sign-up method", "注册方式"]],
    ["가입일", ["Joined", "注册日期"]],
    ["최근 7일 신규 가입", ["New users in the last 7 days", "近 7 天新增用户"]],
    ["최근 가입 회원", ["Recent sign-ups", "最近注册用户"]],
    [
      "최근 본 대학이 없어요.",
      ["No recently viewed schools.", "暂无最近浏览的大学。"],
    ],
    ["기록 지우기", ["Clear history", "清除历史"]],
    [
      "기록을 불러오지 못했어요.",
      ["Unable to load history.", "无法加载历史记录。"],
    ],
    ["다시 시도", ["Try again", "重试"]],
    ["관리자 대시보드", ["Admin dashboard", "管理面板"]],
    ["내 활동 기록", ["My activity", "我的活动记录"]],
    [
      "관리자 권한이 필요해요.",
      ["Admin access is required.", "需要管理员权限。"],
    ],
    [
      "로그인하면 내 투표 기록을 확인할 수 있어요.",
      ["Sign in to see your voting history.", "登录后可查看投票记录。"],
    ],
    ["회원 정보", ["Account information", "账户信息"]],
    [
      "아이디, 닉네임, 선택 입력한 이메일과 비밀번호 해시를 로그인과 계정 관리에 사용합니다. 소셜 로그인 시 제공자가 전달한 계정 식별자와 프로필 정보를 사용합니다.",
      [
        "We use your username, display name, optional email and password hash for sign-in and account management. Social sign-in uses the account ID and profile information provided by your sign-in provider.",
        "我们使用用户名、昵称、选填的邮箱和密码哈希进行登录和账户管理。第三方登录使用服务商提供的账户标识和个人资料。",
      ],
    ],
    ["관심 목록과 성적", ["Favorites and scores", "收藏与成绩"]],
    [
      "비회원의 관심 목록, 비교 대상, 최근 본 대학은 브라우저에 보관합니다. 로그인하면 계정별로 서버에 저장합니다. 성적은 ‘계정에 점수 저장’을 선택한 경우에만 계정에 저장하며 마이페이지에서 삭제할 수 있습니다.",
      [
        "Guest favorites, comparisons and recent views stay in the browser. Signed-in users store them on the server by account. Scores are saved only when you select “Save scores to account” and can be deleted from My page.",
        "访客的收藏、对比列表和最近浏览记录存于浏览器。登录后按账户保存在服务器上。成绩仅在选择“保存成绩到账户”后保存，可在个人主页删除。",
      ],
    ],
    ["쿠키와 투표", ["Cookies and voting", "Cookie 与投票"]],
    [
      "로그인 세션과 중복 투표 방지에 쿠키를 사용합니다. 비회원 투표 쿠키는 30일간 유효합니다. 비회원 참여 기록은 식별자를 해시해 보관하고 일정 기간 활동이 없으면 삭제합니다. 결과 링크를 가진 사람은 회원 탈퇴 시까지, 비회원 결과는 30일 동안 결과를 볼 수 있습니다.",
      [
        "We use cookies for login sessions and to prevent duplicate votes. Guest voting cookies last 30 days. Guest participation records use hashed identifiers and are removed after inactivity. Anyone with a result link can view it until account deletion, or for 30 days for guest results.",
        "我们使用 Cookie 维持登录并防止重复投票。访客投票 Cookie 有效期为 30 天。访客参与记录使用哈希标识符，长期无活动后会删除。持有结果链接者在账户注销前均可查看结果，访客结果可查看 30 天。",
      ],
    ],
    ["수정과 삭제", ["Changes and deletion", "修改与删除"]],
    [
      "마이페이지에서 닉네임과 저장한 정보를 관리하거나 탈퇴할 수 있습니다. 탈퇴 시 계정과 연결된 정보는 삭제되며 개인을 식별할 수 없는 투표 집계는 유지됩니다. 브라우저에 저장한 비회원 데이터는 해당 브라우저에서 별도로 지워 주세요.",
      [
        "Manage your display name, saved information or account deletion from My page. Deleting an account removes associated information. Anonymous vote totals remain. Clear guest data separately in the browser where it is saved.",
        "可在个人主页管理昵称、已保存的信息或注销账户。注销时会删除账户关联信息，保留无法识别个人的投票汇总。请在存储访客数据的浏览器中另行清除这些数据。",
      ],
    ],
    ["서비스 이용", ["Using the service", "使用服务"]],
    [
      "J-unirank는 일본 대학의 학과별 편차치와 유학생 전형을 비교할 수 있는 서비스입니다. 대학과 학과 검색은 로그인 없이도 이용할 수 있습니다.",
      [
        "J-unirank helps you compare hensachi by major and international admissions at Japanese universities. Searching for schools and majors is available without signing in.",
        "J-unirank 提供日本大学各专业偏差值及留学生招生信息的对比服务。无需登录即可搜索大学和专业。",
      ],
    ],
    ["입시 정보의 범위", ["Admissions information", "招生信息范围"]],
    [
      "편차치, 입시 점수, 투표 결과와 추천은 참고 자료이며 합격을 보장하지 않습니다. 지원 전 해당 연도 대학 공식 모집요강에서 자격과 마감일을 확인하세요.",
      [
        "Hensachi, scores, votes and recommendations are for reference only. Admission is never guaranteed. Check eligibility and deadlines in the official guidelines for your admission year.",
        "偏差值、入学成绩、投票结果和推荐仅供参考，不保证录取。申请前请查阅当年大学官方招生简章，确认资格与截止日期。",
      ],
    ],
    ["계정과 투표", ["Accounts and voting", "账户与投票"]],
    [
      "본인의 계정만 사용하고 비밀번호를 안전하게 관리하세요. 타인의 정보를 도용하거나 자동화된 반복 투표로 순위를 조작하는 행위는 허용되지 않습니다.",
      [
        "Use your own account and keep your password safe. Impersonation and automated voting intended to manipulate rankings are prohibited.",
        "请仅使用本人账户并妥善保管密码。禁止冒用他人信息或通过自动重复投票操纵排名。",
      ],
    ],
    ["자료 이용", ["Use of materials", "资料使用"]],
    [
      "대학 명칭과 로고, 원문 자료의 권리는 각 권리자에게 있습니다. 입시 정보를 인용할 때는 원문과 기준 연도를 확인하세요.",
      [
        "University names, logos and source materials belong to their respective owners. Verify the original source and year when citing admissions information.",
        "大学名称、校徽和原始资料的权利归各权利人所有。引用招生信息时请确认原文与适用年份。",
      ],
    ],
    [
      "아이디는 한글·일문·영문·숫자와 . _ - 기호로 2~40자까지 가능해요.",
      [
        "Use 2–40 Korean, Japanese or English letters, numbers, dots, underscores or hyphens.",
        "用户名可包含 2–40 个韩文、日文、英文字母、数字、点、下划线或连字符。",
      ],
    ],
    ["닉네임을 변경했어요.", ["Display name updated.", "昵称已修改。"]],
    ["탈퇴가 완료됐어요.", ["Account deleted.", "账户已注销。"]],
    [
      "점수를 계정에 저장했어요.",
      ["Scores saved to your account.", "成绩已保存到账户。"],
    ],
    ["관심 학과에서 해제했어요.", ["Major removed.", "已取消收藏专业。"]],
    [
      "학과는 1,000개까지 저장할 수 있어요.",
      ["Save up to 1,000 majors.", "最多可收藏 1,000 个专业。"],
    ],
    [
      "마이페이지의 관심 학과에 저장했어요.",
      ["Major saved to My page.", "已保存至个人主页的收藏专业。"],
    ],
    [
      "계정에 저장한 점수를 삭제할까요?",
      ["Delete saved scores from your account?", "删除账户中已保存的成绩？"],
    ],
    [
      "저장 가능한 학과 수는 1,000개예요.",
      ["You can save up to 1,000 majors.", "最多可收藏 1,000 个专业。"],
    ],
    ["관심 목록을 복사했어요.", ["Favorites copied.", "已复制收藏列表。"]],
    [
      "최근 본 대학 기록을 지울까요?",
      ["Clear recently viewed schools?", "清除最近浏览的大学记录？"],
    ],
  ]);
  const prefectures = [
    "홋카이도 아오모리 이와테 미야기 아키타 야마가타 후쿠시마 이바라키 도치기 군마 사이타마 지바 도쿄 가나가와 니가타 도야마 이시카와 후쿠이 야마나시 나가노 기후 시즈오카 아이치 미에 시가 교토 오사카 효고 나라 와카야마 돗토리 시마네 오카야마 히로시마 야마구치 도쿠시마 가가와 에히메 고치 후쿠오카 사가 나가사키 구마모토 오이타 미야자키 가고시마 오키나와",
    "Hokkaido Aomori Iwate Miyagi Akita Yamagata Fukushima Ibaraki Tochigi Gunma Saitama Chiba Tokyo Kanagawa Niigata Toyama Ishikawa Fukui Yamanashi Nagano Gifu Shizuoka Aichi Mie Shiga Kyoto Osaka Hyogo Nara Wakayama Tottori Shimane Okayama Hiroshima Yamaguchi Tokushima Kagawa Ehime Kochi Fukuoka Saga Nagasaki Kumamoto Oita Miyazaki Kagoshima Okinawa",
    "北海道 青森 岩手 宫城 秋田 山形 福岛 茨城 栃木 群马 埼玉 千叶 东京 神奈川 新潟 富山 石川 福井 山梨 长野 岐阜 静冈 爱知 三重 滋贺 京都 大阪 兵库 奈良 和歌山 鸟取 岛根 冈山 广岛 山口 德岛 香川 爱媛 高知 福冈 佐贺 长崎 熊本 大分 宫崎 鹿儿岛 冲绳",
  ].map((row) => row.split(" "));
  prefectures[0].forEach((ko, i) =>
    labels.set(ko, [prefectures[1][i], prefectures[2][i]]),
  );

  function localize(ko, ja, lang) {
    if (lang === "ko") return ko;
    if (lang === "ja") return ja;
    if (Array.isArray(ko)) {
      return ko.map((word, i) => localize(word, ja[i], lang));
    }
    const zh = lang === "zh";
    const label = labels.get(ko);
    if (label) return label[zh ? 1 : 0];
    let m;
    if ((m = /^원문 (\d+)쪽$/.exec(ko)))
      return zh ? "原文第 " + m[1] + " 页" : "Source p. " + m[1];
    if ((m = /^순위 산정 ([\d,]+)개교$/.exec(ko)))
      return zh ? m[1] + " 所大学参与排名" : m[1] + " ranked";
    if ((m = /^([\d,]+)개 대학(의 학과별 편차치)?$/.exec(ko))) {
      const schools =
        m[1] + (zh ? " 所大学" : m[1] === "1" ? " school" : " schools");
      return !m[2]
        ? schools
        : zh
          ? schools + "的专业偏差值"
          : "Scores by major across " + schools;
    }
    if ((m = /^ \(([\d.]+)점 부족\)$/.exec(ko)))
      return zh ? "（差 " + m[1] + " 分）" : " (" + m[1] + " short)";
    if (
      (m =
        /^2027학년도 모집단위 (\d+)개의 예상 편차치를 평균해 전국 순위를 매겼어요\.(?: BF (\d+)개는 계산에서 제외했어요\.)?$/.exec(
          ko,
        ))
    ) {
      const [, n, bf] = m;
      return zh
        ? "全国排名按 2027 学年 " +
            n +
            " 个招生单位的平均预估偏差值计算。" +
            (bf ? "已排除 " + bf + " 个 BF 单位。" : "")
        : "National rank uses the mean estimated score for " +
            n +
            (n === "1" ? " program" : " programs") +
            " in 2027." +
            (bf ? " BF entries excluded: " + bf + "." : "");
    }
    if ((m = /^수치 공개 학과 ([\d,]+)개$/.exec(ko)))
      return zh ? m[1] + " 个专业已公布分值" : "Scored programs: " + m[1];
    if (
      (m = /^앞으로 ([\d,]+)회 더 선택하면 나의 TOP 10을 볼 수 있어요\.$/.exec(
        ko,
      ))
    )
      return zh
        ? "再投 " + m[1] + " 次即可查看你的前十名。"
        : "Vote " +
            m[1] +
            (m[1] === "1" ? " more time" : " more times") +
            " to see your top 10.";
    if ((m = /^([\d,]+)전 ([\d,]+)승 ([\d,]+)패$/.exec(ko)))
      return zh
        ? m[1] + " 场 " + m[2] + " 胜 " + m[3] + " 负"
        : m[1] + " played · " + m[2] + " W · " + m[3] + " L";
    if ((m = /^([\d,]+)회 투표로 뽑은 나의 TOP 10$/.exec(ko)))
      return zh
        ? "根据 " + m[1] + " 次投票选出的我的前十名"
        : "My top 10 from " + m[1] + " votes";
    if ((m = /^전체 ([\d,]+)위$/.exec(ko)))
      return zh ? "总排名第 " + m[1] + " 名" : "Overall #" + m[1];
    if (
      (m =
        /^이 브라우저에 비회원으로 저장한 대학·학과가 ([\d,]+)개 있어요\.$/.exec(
          ko,
        ))
    )
      return zh
        ? "此浏览器中有 " + m[1] + " 个以访客身份收藏的大学或专业。"
        : "Guest favorites in this browser: " + m[1];
    return ja ?? ko;
  }
  return localize;
})();
