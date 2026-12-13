/*
本文件核对虚构种子内容的语言完整性和业务字段契约。
*/
package cms

import "testing"

/*
TestDemoDictionaries 验证三个示例语言均符合启用语言时使用的界面词典要求。
  - t 记录各语言的检查结果。
*/
func TestDemoDictionaries(t *testing.T) {
	service := Service{RequiredUIKeys: RequiredUIKeys()}
	for _, language := range demoLanguages {
		t.Run(language.Code, func(t *testing.T) {
			dictionary, err := demoDictionary(language.Code)
			if err != nil {
				t.Fatal(err)
			}
			if err := service.validateDictionary(dictionary); err != nil {
				t.Fatal(err)
			}
		})
	}
}
